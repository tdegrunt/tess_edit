// <div data-controller="tess-edit"> … </div>
//
// Values:
//   kit       what the editor makes: the key of a kit the host registered
//             (see core/registry.js); may be left out when there is one
//   document  JSON of the document to load (falls back to the json input, then a sample)
//   sample    load the sample document when there is nothing else (default true)
//   frame     a border with rounded corners around the editor (default true); a
//             host that frames it itself, such as a card it fills, turns it off
//   panels    "split" (Blocks and Layers left, Inspect right), "left" or "right" (all panels
//             as tabs on one side). The default; a choice made in the editor's
//             top bar is remembered per browser. Below NARROW_WIDTH the editor
//             puts all panels on the left, whatever the choice, to leave room
//             for the canvas, and below COMPACT_WIDTH (a phone) in a sheet
//             below the canvas, shown and hidden from the top bar and opened
//             by a tap on a block. A kit without blocks (blocks: false) has
//             Inspect on the right only, or in the sheet.
//   compileUrl  the engine's compile endpoint, for a kit that compiles on the
//               server (default /tess_edit/compile, the engine mounted at
//               /tess_edit, see export/compile.js)
//   mediaUrl    the host's images, chosen and uploaded in Image blocks (see
//               core/media.js); without it images only have a URL
//   variablesUrl  the variables a template can use, suggested while typing {{
//                 and browsed with { } buttons (see core/variables.js), e.g.
//                 Liquidum's /liquidum/variables?roots=…; a host can change it,
//                 e.g. when the class a template is for changes
//   filtersUrl  the filters a template can use, suggested after a | with their
//               arguments (see core/variables.js), e.g. Liquidum's /liquidum/filters
//   tagsUrl     the tags, suggested after {% (a block with its end tag), e.g.
//               Liquidum's /liquidum/tags
//   translationsUrl  the host's translations for Liquid's t filter ({{ '.greeting' | t }}),
//                    shown in a language chosen in the top bar, listed and edited
//                    while pointed at, and made from selected text (see
//                    core/translations.js)
//   lock        JSON: only the insides of some blocks and some root fields can
//               change, e.g. {"except": ["content"], "fields": ["data.subject"]}
//               (see core/lock.js)
//   blocks      JSON: the only block types that can be added, e.g. ["text", "image"];
//               without it, all of the kit's
//   values      JSON: the host's values for the document's Liquid, by expression
//               ({"customer.first_name": "Ada"}), shown in place of it until the
//               caret goes into it (see core/values.js); also from the kit's
//               canvas result, or set with setValues
//   options     JSON: anything a host's blocks need from the page, as
//               editor.options, e.g. the choices of a select field
//               (options: (editor) => editor.options.parties)
// Targets (all optional, usually hidden inputs in a form):
//   jsonInput, htmlInput, …  kept up to date with every change: the JSON and
//                    the kit's outputs, an <output>Input target for each
//                    (e.g. mjmlInput for an email's mjml)
//   slot             an element of the host's, named by data-tess-edit-slot,
//                    that a "slot" field shows in Inspect (see ui/inspector.js)
//   translations     a <script type="application/json"> with the editor's words
//                    in the page's language (see core/i18n.js)
// Events:
//   tess-edit:change  detail: { json, ...the kit's outputs, errors, document },
//                     e.g. { json, html, errors, document }, with errors saying
//                     why an output could not be made

import { Controller } from "@hotwired/stimulus"
import { accepted, ancestors, createDocument, createFromPalette, duplicate, find, findType, getValue, insert, itemType, misfit, move, normalize, remove, setValue, walk } from "tess_edit/core/document"
import { History } from "tess_edit/core/history"
import { setTranslations, t } from "tess_edit/core/i18n"
import { canEditField, canFill, isFree, parseLock } from "tess_edit/core/lock"
import { fieldsFor, getBlock, getKit, kits, inlinePart, inlineParts, paletteItems, paletteSources } from "tess_edit/core/registry"
import { baseBreakpoint, breakpointsOf, resetAt, setValueAt } from "tess_edit/core/responsive"
import { COMPILE_URL } from "tess_edit/export/compile"
import { IMAGE_FIELD, fetchMedia, uploadMedia } from "tess_edit/core/media"
import { Translations, keysIn, suggestKey, toTranslation, translationTag } from "tess_edit/core/translations"
import { Values } from "tess_edit/core/values"
import { Variables } from "tess_edit/core/variables"
import { liquidScope } from "tess_edit/core/liquid"
import { LiquidChecker } from "tess_edit/core/liquid_check"
import { addColumn, addRow, cellOf, columnCount, deleteColumn, deleteRow, nextCell, position, rows, wrapRow } from "tess_edit/core/table"
import { Canvas } from "tess_edit/ui/canvas"
import { freeChild, number } from "tess_edit/ui/free_layout"
import { Tree } from "tess_edit/ui/tree"
import { Inspector } from "tess_edit/ui/inspector"
import { TextEditing } from "tess_edit/ui/text_editing"
import { VariableMenu } from "tess_edit/ui/variable_menu"
import { TranslationPopover } from "tess_edit/ui/translation_popover"
import { askTranslationKey } from "tess_edit/ui/translate_dialog"
import { renderBlocksPanel } from "tess_edit/ui/blocks_panel"
import { debounce, h } from "tess_edit/ui/dom"
import { icon } from "tess_edit/ui/icons"

const TOOL = "w-8 h-8 flex items-center justify-center rounded-md text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
const TAB = "shrink-0 whitespace-nowrap px-3 h-12 text-[13px] font-medium border-b-2 -mb-px"
const PANELS = ["left", "split", "right"]
const PANELS_KEY = "tess_edit:panels"
// Where each tab is, per kit (its own panels are tabs too)
const TABS_KEY = "tess_edit:tabs"
const SIDES = ["left", "right"]
// The canvas's zoom: the steps the buttons and keys go through, and its range
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
const MIN_ZOOM = ZOOMS[0]
const MAX_ZOOM = ZOOMS[ZOOMS.length - 1]
const TRANSLATION_LOCALE_KEY = "tess_edit:translation_locale"
// Two sidebars (256px + 320px) leave too little canvas below this editor width.
const NARROW_WIDTH = 1000
// Even one sidebar (320px) leaves too little canvas below this editor width.
const COMPACT_WIDTH = 640
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

// A new block where it was let go in a free layout
function placed(node, at) {
  if (at) node.data = { ...node.data, x: at.x, y: at.y }
  return node
}

// Puts the children in an element unless they're there already: moving them
// would reconnect the controllers in them
function setChildren(element, children) {
  const current = [...element.children]
  if (current.length !== children.length || children.some((child, index) => current[index] !== child)) element.replaceChildren(...children)
}

export default class extends Controller {
  static values = { kit: String, document: String, sample: { type: Boolean, default: true }, frame: { type: Boolean, default: true }, panels: { type: String, default: "split" }, compileUrl: { type: String, default: COMPILE_URL }, mediaUrl: String, variablesUrl: String, filtersUrl: String, tagsUrl: String, translationsUrl: String, values: String, lock: String, blocks: String, options: String }
  static targets = ["jsonInput", "slot", "translations"]

  connect() {
    if (this.hasTranslationsTarget) setTranslations(this.parseJson(this.translationsTarget.textContent, "translations"))
    // Without a kit, the one the host registered
    this.kit = this.kitValue ? getKit(this.kitValue) : kits().length === 1 ? kits()[0] : null
    if (!this.kit) {
      const problem = this.kitValue ? `there is no kit ${this.kitValue}` : kits().length ? "say which kit with data-tess-edit-kit-value" : "no kit is registered"
      this.element.textContent = `TessEdit: ${problem} (see registerKit)`
      throw new Error(`TessEdit: ${problem}`)
    }
    this.lock = parseLock(this.lockValue)
    this.allowedTypes = this.parseJson(this.blocksValue, "blocks")
    this.options = this.parseJson(this.optionsValue, "options") || {}
    // The host's tiles from palette sources (core/registry.js), by source key
    this.sources = new Map()
    this.history = new History()
    this.doc = this.loadInitial()
    this.selectedId = this.doc.id
    this.editingId = null
    this.editingPart = null
    this.drag = null
    this.mode = "edit"
    this.device = this.kit.devices?.[0]?.key || null
    // The tab open in each pane, by the side it shows on ("sheet" on a compact editor)
    this.openTabs = {}
    this.zoom = 1
    this.narrow = false
    this.compact = false
    this.sheetOpen = false
    this.requests = {}
    this.media = { enabled: Boolean(this.mediaUrlValue), images: [], uploading: false, error: null }
    this.variables = new Variables(this.variablesUrlValue, { filtersUrl: this.filtersUrlValue, tagsUrl: this.tagsUrlValue })
    this.translations = new Translations(this.translationsUrlValue)
    this.translationPopover = this.translations.enabled ? new TranslationPopover(this) : null
    this.values = new Values()
    this.values.set(this.parseJson(this.valuesValue, "values"))
    this.translationLocaleChoice = this.stored(TRANSLATION_LOCALE_KEY)
    this.variableMenu = this.variables.enabled || this.translations.enabled ? new VariableMenu(this) : null
    // What's wrong with the Liquid: marked in Layers, under a field, in the text being edited
    this.liquidChecker = new LiquidChecker(this)
    this.liquidChecker.subscribe(() => this.showLiquidProblems())

    this.scheduleCanvas = debounce(() => this.renderCanvas(), 60)
    this.scheduleOutputs = debounce(() => this.writeOutputs(), 300)

    this.build()
    this.renderAll()
    this.writeOutputs()
    // The form it's in waits for the outputs still to be written (beforeSubmit)
    this.form = this.element.closest("form")
    this.beforeSubmit = this.beforeSubmit.bind(this)
    this.form?.addEventListener("submit", this.beforeSubmit, true)
    if (this.media.enabled) this.loadMedia()
    this.loadSources()
    if (this.translations.enabled) {
      this.translations.subscribe(() => this.showTranslations())
      this.loadTranslations()
    }
    // Values show on the canvas and in text being edited
    this.values.subscribe(() => {
      this.canvas.annotate()
      this.textEditing.refreshValues()
    })
    this.element.tessEdit = this
  }

  showLiquidProblems() {
    this.tree.render()
    this.inspector.showLiquidProblems()
    this.textEditing.refreshProblems()
  }

  // Other values from the host, once it's connected
  valuesValueChanged() {
    if (this.values) this.values.set(this.parseJson(this.valuesValue, "values"))
  }

  // Points the editor at other variables (variablesUrl), once it's connected
  variablesUrlValueChanged() {
    if (!this.variables) return
    this.variables = new Variables(this.variablesUrlValue, { filtersUrl: this.filtersUrlValue, tagsUrl: this.tagsUrlValue })
    if (!this.variableMenu && this.variables.enabled) {
      this.variableMenu = new VariableMenu(this)
      this.textEditing.menu = this.variableMenu
    }
    this.inspector.render()
    this.liquidChecker?.schedule()
    // A kit's canvas may depend on them, like a preview with sample values
    this.scheduleCanvas()
  }

  // The host's element for a slot field, if it gave one
  slot(name) {
    return this.slotTargets.find((element) => element.dataset.tessEditSlot === name) || null
  }

  // --- translations -------------------------------------------------------------

  // The language translations show in: the one chosen in the top bar, else
  // the host's first; null shows their Liquid ("Keys")
  get translationLocale() {
    const { locales } = this.translations
    if (this.translationLocaleChoice === "") return null
    return locales.includes(this.translationLocaleChoice) ? this.translationLocaleChoice : locales[0] || null
  }

  setTranslationLocale(locale) {
    this.translationLocaleChoice = locale
    try {
      localStorage.setItem(TRANSLATION_LOCALE_KEY, locale)
    } catch {}
    this.showTranslations()
  }

  // The keys in the document the editor doesn't have yet
  loadTranslations() {
    if (this.translations.enabled) this.translations.load(keysIn(this.doc))
  }

  showTranslations() {
    this.renderTopBar()
    this.canvas.showTranslations()
    this.textEditing.refreshTranslations()
    this.inspector.refreshTranslations()
    this.translationPopover?.refresh()
  }

  // Keeps a text as a translation in the editor's language (the host's first
  // in "Keys"), under a key the user confirms, and gives its t filter; null
  // when it isn't. Its Liquid variables become placeholders, given as the
  // filter's arguments: "Hi {{ user.name }}" is kept as "Hi %{name}", in
  // {{ '.hi' | t: name: user.name }}.
  async makeTranslatable(text) {
    const translations = this.translations
    const locale = this.translationLocale || translations.locales[0]
    if (!locale) {
      this.flash(translations.error || t("There are no languages to translate into yet."))
      return null
    }
    const translation = toTranslation(text)
    if (translation.error) {
      this.flash(translation.error)
      return null
    }
    const key = await askTranslationKey(this.root, {
      text: translation.text,
      locale,
      suggested: suggestKey(text),
      existing: async (key) => {
        await translations.load([key])
        return translations.value(key, locale)
      }
    })
    if (!key) return null
    try {
      await translations.save(key, locale, translation.text)
    } catch (error) {
      this.flash(error.message)
      return null
    }
    return translationTag(key, translation.args)
  }

  parseJson(value, name) {
    if (!value) return null
    try {
      return JSON.parse(value)
    } catch (error) {
      console.error(`TessEdit: the ${name} value is not JSON`, error)
      return null
    }
  }

  // The palette sources' tiles; a source whose items are null has none here
  async loadSources() {
    await Promise.all(
      paletteSources().map(async (source) => {
        try {
          const items = await source.items(this)
          if (items) this.sources.set(source.key, { source, items, error: null })
        } catch (error) {
          this.sources.set(source.key, { source, items: [], error: error.message })
        }
      })
    )
    if (this.sources.size) renderBlocksPanel(this, this.blocksElement)
  }

  async loadMedia() {
    try {
      this.media.images = await fetchMedia(this.mediaUrlValue)
      this.media.error = null
    } catch (error) {
      this.media.error = error.message
    }
    this.inspector?.render()
  }

  // Puts one of the host's images in a block's image field (an Image block's
  // image by default): its id and its URL
  chooseImage(id, image, field = IMAGE_FIELD) {
    if (!this.canEditField(id, field.key)) return
    this.commit((doc) => {
      setValue(doc, id, field.source, "upload")
      setValue(doc, id, field.image, image.id)
      setValue(doc, id, field.key, image.url)
    })
  }

  // Takes the image out of a block's image field, as one undo step
  clearImage(id, field = IMAGE_FIELD) {
    if (!this.canEditField(id, field.key)) return
    this.commit((doc) => {
      setValue(doc, id, field.image, "")
      setValue(doc, id, field.key, "")
    })
  }

  // An image file dropped on a block: shown at once, then uploaded
  async dropImage(id, file, field = IMAGE_FIELD) {
    this.select(id)
    const url = URL.createObjectURL(file)
    this.canvas.preview(id, getValue(find(this.doc, id).node, field.key), url)
    await this.uploadImage(id, file, field)
    // On failure the canvas goes back to the block's own image
    if (this.media.error) this.renderCanvas()
    URL.revokeObjectURL(url)
  }

  async uploadImage(id, file, field = IMAGE_FIELD) {
    this.media.uploading = true
    this.media.error = null
    this.inspector.render()
    try {
      const image = await uploadMedia(this.mediaUrlValue, file)
      this.media.images = [...this.media.images.filter((other) => other.id !== image.id), image]
      this.chooseImage(id, image, field)
    } catch (error) {
      this.media.error = error.message
    } finally {
      this.media.uploading = false
      this.inspector.render()
    }
  }

  disconnect() {
    this.form?.removeEventListener("submit", this.beforeSubmit, true)
    this.scheduleCanvas.cancel()
    this.scheduleOutputs.cancel()
    Object.values(this.requests).forEach((request) => request.abort())
    this.textEditing?.stop()
    this.liquidChecker?.stop()
    this.variableMenu?.close()
    this.translationPopover?.hide({ force: true })
    this.closeMenu()
    this.resizeObserver?.disconnect()
    document.removeEventListener("mousedown", this.outsideClick)
    document.removeEventListener("keydown", this.menuKeydown, true)
    window.removeEventListener("resize", this.closeMenuOnResize)
    window.removeEventListener("blur", this.endPanReady)
    this.root?.remove()
    delete this.element.tessEdit
  }

  loadInitial() {
    const source = this.documentValue || (this.hasJsonInputTarget && this.jsonInputTarget.value)
    if (source && source.trim()) {
      try {
        return normalize(source, { kit: this.kit.key })
      } catch (error) {
        console.error("TessEdit: could not load the document", error)
      }
    }
    return this.sampleValue && this.kit.starter ? this.kit.starter() : createDocument(this.kit.key)
  }

  // --- public API -------------------------------------------------------------

  getDocument() {
    return JSON.parse(JSON.stringify(this.doc))
  }

  // The host's values for the document's Liquid, by expression (core/values.js)
  setValues(values) {
    this.values.set(values)
  }

  setDocument(input) {
    this.stopEditing()
    this.history.record(JSON.stringify(this.doc))
    this.doc = normalize(input, { kit: this.kit.key })
    this.selectedId = this.doc.id
    this.renderAll()
  }

  // The JSON and the kit's outputs, e.g. { json, html, errors }
  async export() {
    const { outputs, errors } = await this.kit.outputs(this.doc, { compileUrl: this.compileUrlValue })
    return { json: JSON.stringify(this.doc), ...outputs, errors }
  }

  // --- locking ------------------------------------------------------------------

  isFree(id) {
    return id !== this.doc.id && isFree(this.doc, this.lock, id)
  }

  canFill(parentId) {
    return canFill(this.doc, this.lock, parentId)
  }

  canEditField(id, key) {
    return canEditField(this.doc, this.lock, id, key)
  }

  // The block types that may be added to the node: none when it is locked,
  // only the allowed ones when the host limits them.
  accepted(parentId) {
    if (!this.canFill(parentId)) return []
    return accepted(this.doc, parentId).filter((type) => this.allows(type))
  }

  // Whether a block of the type can go in the node; with `moving`, a block
  // that is in the document already, which can always move where it fits
  // A palette source's tile counts as moving: the host gave it, so the allowed
  // blocks don't apply.
  canInsert(parentId, type, { moving = false } = {}) {
    if (!moving) return this.accepted(parentId).includes(type)
    return this.canFill(parentId) && accepted(this.doc, parentId, { moving }).includes(type)
  }

  allows(type) {
    return !this.allowedTypes || this.allowedTypes.includes(type)
  }

  // The Blocks panel's tiles
  paletteItems() {
    return paletteItems(this.kit.key).filter((item) => this.allows(item.type))
  }

  // --- layout -------------------------------------------------------------------

  build() {
    this.blocksElement = h("div", { class: "flex-1 overflow-y-auto pb-4" })
    this.treeElement = h("div", { class: "flex-1 overflow-y-auto" })
    // The kit's own panels (registerKit's panels), a tab each after Inspect;
    // those this editor has (visible), decided once
    this.kitPanels = (this.hasBlocks ? this.kit.panels || [] : []).filter((panel) => !panel.visible || panel.visible(this)).map((panel) => ({ ...panel, element: h("div", { class: "hidden flex-1 overflow-y-auto min-h-0", dataset: { tessEditPanel: panel.key } }) }))
    this.inspectorElement = h("div", { class: "flex flex-1 flex-col min-h-0", dataset: { tessEditPanel: "inspect" } })
    // Each tab is a panel, in the pane on either side of the canvas it was put in
    this.tabs = this.hasBlocks
      ? [
          { key: "blocks", label: "Blocks", element: this.blocksElement },
          { key: "layers", label: "Layers", element: this.treeElement },
          { key: "inspect", label: "Inspect", element: this.inspectorElement },
          ...this.kitPanels.map((panel) => ({ key: panel.key, label: panel.label, element: panel.element }))
        ]
      : []
    this.arrangement = this.storedArrangement() || this.preset([this.storedPanels(), this.panelsValue].find((value) => PANELS.includes(value)) || "split")
    // A kit's panel that asks to (open) is the tab open at first, in whichever pane shows it
    const opened = this.kitPanels.find((panel) => panel.open?.(this))
    if (opened) this.openTabs = { left: opened.key, right: opened.key, sheet: opened.key }
    this.panes = Object.fromEntries(SIDES.map((side) => [side, { side, element: h("aside", { dataset: { tessEditPane: side } }), strip: this.tabStrip(side) }]))
    this.inspectPanel = h("aside")
    this.sheetClose = h("button", { type: "button", title: t("Hide panels"), class: `${TOOL} ml-auto self-center`, html: icon("close"), onclick: () => this.setSheetOpen(false) })
    this.textToolbar = h("div", { class: "hidden absolute left-1/2 top-3 z-20 -translate-x-1/2 flex items-center gap-0.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-1.5 py-1 shadow-md" })
    // Zoomed by scaling the iframe (applyZoom): what's in it lays out as in a
    // browser zoomed as much
    this.frame = h("iframe", { class: "block h-full w-full border-0 bg-white origin-top-left", title: t("%{name} canvas", { name: t(this.kit.name) }) })
    this.frameWrap = h("div", { class: "relative h-full mx-auto overflow-hidden transition-[width] duration-200" }, this.frame)
    // Where a tab dragged off its pane makes a pane of its own on a side that has none
    this.dropZones = Object.fromEntries(SIDES.map((side) => [side, this.dropZone(side)]))
    this.topBar = h("div", { class: "flex items-center gap-1 h-12 px-3 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shrink-0" })
    this.body = h("div", { class: "flex flex-1 min-h-0" })

    this.root = h(
      "div",
      { class: `tess-edit relative flex flex-col h-full min-h-[560px] overflow-hidden ${this.frameValue ? "rounded-lg border border-gray-200 dark:border-gray-700 " : ""}bg-gray-50 dark:bg-gray-900 text-sm text-gray-800 dark:text-gray-200 antialiased dark:[color-scheme:dark]`, tabindex: "-1", onkeydown: (event) => this.onKeydown(event), onkeyup: (event) => this.onKeyup(event) },
      this.topBar,
      this.body
    )
    this.errorBar = h("div", { class: "hidden absolute inset-x-3 bottom-3 z-20 rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/40 px-3 py-2 text-xs text-red-700 dark:text-red-300 shadow-sm", role: "alert" })
    this.main = h("main", { class: "relative flex-1 min-w-0 min-h-0 bg-gray-100 dark:bg-gray-900", ondragover: (event) => this.drag && event.preventDefault() }, this.textToolbar, this.frameWrap, this.errorBar, this.dropZones.left, this.dropZones.right)
    this.arrangePanels()
    this.element.append(this.root)

    this.canvas = new Canvas(this, this.frame)
    this.tree = new Tree(this, this.treeElement)
    this.inspector = new Inspector(this, this.inspectorElement)
    this.textEditing = new TextEditing(this.textToolbar, { menu: this.variableMenu, editor: this })
    renderBlocksPanel(this, this.blocksElement)
    for (const panel of this.kitPanels) panel.render?.(panel.element, this)
    this.observeWidth()

    // The insert menu closes on a mousedown outside it (here or in the canvas,
    // see Canvas#listen), on Escape anywhere, and when the window resizes.
    this.outsideClick = (event) => {
      if (this.menu && !this.menu.contains(event.target)) this.closeMenu({ outside: true })
    }
    this.menuKeydown = (event) => {
      if (this.menu && event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        this.closeMenu()
      }
    }
    this.closeMenuOnResize = () => this.closeMenu()
    this.endPanReady = () => this.canvas.pan.setReady(false)
    window.addEventListener("blur", this.endPanReady)
    document.addEventListener("mousedown", this.outsideClick)
    document.addEventListener("keydown", this.menuKeydown, true)
    window.addEventListener("resize", this.closeMenuOnResize)
  }

  // The panes either side of the canvas, each with the tabs put in it (see
  // moveTab); one without tabs isn't shown. Narrow, the panes are one on the
  // left (or the right, when that's the only one); compact, they're one sheet
  // below the canvas, while it is open.
  arrangePanels() {
    const panelClass = (border, width) => `${width} shrink-0 flex flex-col ${border} border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 min-h-0`
    const sheetClass = `${panelClass("border-t", "h-1/2")}${this.sheetOpen ? "" : " hidden"}`
    // Only the sidebars move: moving <main> would reload the canvas iframe and blank it.
    if (!this.main.isConnected) this.body.append(this.main)
    this.body.classList.toggle("flex-col", this.compact)
    this.inspector?.freezeSlots()
    if (!this.hasBlocks) {
      this.inspectPanel.className = this.compact ? sheetClass : panelClass("border-l", "w-80")
      const children = this.compact ? [this.sheetHeader(t("Inspect")), this.inspectorElement] : [this.inspectorElement]
      setChildren(this.inspectPanel, children)
      if (this.main.nextSibling !== this.inspectPanel) this.main.after(this.inspectPanel)
      return
    }
    const shown = this.shownPanes
    const both = shown.length === 2
    for (const side of SIDES) {
      const pane = this.panes[side]
      const showing = shown.find((each) => each.element === pane.element)
      if (!showing) {
        pane.element.remove()
        continue
      }
      const width = !both ? "w-80" : showing.keys.includes("inspect") ? "w-80" : "w-64"
      pane.element.className = showing.side === "sheet" ? sheetClass : panelClass(side === "left" ? "border-r" : "border-l", width)
      setChildren(pane.element, [pane.strip, ...showing.keys.map((key) => this.tab(key).element)])
      if (side === "left" && showing.side !== "sheet") {
        if (this.main.previousSibling !== pane.element) this.main.before(pane.element)
      } else if (this.main.nextSibling !== pane.element) this.main.after(pane.element)
    }
  }

  // The panes shown, by the side they show on, with their tabs in order
  get shownPanes() {
    const { left, right } = this.arrangement
    if (this.compact) return [{ side: "sheet", element: this.panes.left.element, strip: this.panes.left.strip, keys: [...left, ...right] }]
    if (this.narrow && left.length && right.length) return [{ side: "left", element: this.panes.left.element, strip: this.panes.left.strip, keys: [...left, ...right] }]
    return SIDES.filter((side) => this.arrangement[side].length).map((side) => ({ ...this.panes[side], keys: this.arrangement[side] }))
  }

  tab(key) {
    return this.tabs.find((tab) => tab.key === key)
  }

  // The tabs in the panes a preset puts them in: all on one side, or split
  // with Inspect on the right, and a kit's panel on its side (left unless
  // its side is "right")
  preset(panels) {
    const keys = this.tabs.map((tab) => tab.key)
    if (panels === "left") return { left: keys, right: [] }
    if (panels === "right") return { left: [], right: keys }
    return { left: keys.filter((key) => this.splitSide(key) === "left"), right: keys.filter((key) => this.splitSide(key) === "right") }
  }

  // The side a tab is on when the panels are split
  splitSide(key) {
    if (key === "inspect") return "right"
    return this.kitPanels.find((panel) => panel.key === key)?.side === "right" ? "right" : "left"
  }

  // Where the tabs were put last, with tabs it doesn't know of yet (a kit's
  // new panel, or one another editor of the kit doesn't have) where the split
  // preset puts them, or in the other pane when that side has none: never a
  // pane of its own
  storedArrangement() {
    if (!this.hasBlocks) return null
    let stored
    try {
      stored = JSON.parse(this.stored(`${TABS_KEY}:${this.kit.key}`) || "null")
    } catch {
      return null
    }
    if (!stored || !SIDES.every((side) => Array.isArray(stored[side]))) return null
    const keys = this.tabs.map((tab) => tab.key)
    const arrangement = Object.fromEntries(SIDES.map((side) => [side, [...new Set(stored[side])].filter((key) => keys.includes(key))]))
    arrangement.right = arrangement.right.filter((key) => !arrangement.left.includes(key))
    for (const key of keys) {
      if (arrangement.left.includes(key) || arrangement.right.includes(key)) continue
      const side = this.splitSide(key)
      const other = side === "left" ? "right" : "left"
      arrangement[arrangement[side].length || !arrangement[other].length ? side : other].push(key)
    }
    return arrangement
  }

  // The preset the arrangement is: a side with no tabs, or split
  get panels() {
    if (!this.arrangement.right.length) return "left"
    if (!this.arrangement.left.length) return "right"
    return "split"
  }

  // A pane's tabs, which a tab can be dragged to from the other pane, and
  // within to put it elsewhere in the row
  tabStrip(side) {
    const strip = h("div", { role: "tablist", class: "flex border-b border-gray-200 dark:border-gray-700 px-2 shrink-0 overflow-x-auto" })
    strip.addEventListener("dragover", (event) => {
      if (!this.tabDrag) return
      event.preventDefault()
      event.dataTransfer.dropEffect = "move"
      this.showTabDrop(strip, this.tabDropIndex(strip, event.clientX))
    })
    strip.addEventListener("dragleave", (event) => !strip.contains(event.relatedTarget) && this.showTabDrop(null))
    strip.addEventListener("drop", (event) => {
      if (!this.tabDrag) return
      event.preventDefault()
      this.moveTab(this.tabDrag, this.paneSide(strip), this.tabDropIndex(strip, event.clientX))
    })
    return strip
  }

  // The side of the pane a strip is in (the left pane is also the combined one)
  paneSide(strip) {
    return SIDES.find((side) => this.panes[side].strip === strip)
  }

  // Where in a strip's row of tabs a tab let go at x goes
  tabDropIndex(strip, x) {
    const buttons = [...strip.querySelectorAll("[data-tess-edit-tab]")].filter((button) => button.dataset.tessEditTab !== this.tabDrag)
    const index = buttons.findIndex((button) => {
      const rect = button.getBoundingClientRect()
      return x < rect.left + rect.width / 2
    })
    return index === -1 ? buttons.length : index
  }

  showTabDrop(strip, index) {
    this.tabIndicator ||= h("span", { class: "pointer-events-none self-stretch my-2 w-0.5 shrink-0 rounded bg-blue-600 dark:bg-blue-400" })
    if (!strip) return this.tabIndicator.remove()
    const buttons = [...strip.querySelectorAll("[data-tess-edit-tab]")].filter((button) => button.dataset.tessEditTab !== this.tabDrag)
    if (buttons[index]) buttons[index].before(this.tabIndicator)
    else if (buttons.length) buttons.at(-1).after(this.tabIndicator)
    else strip.append(this.tabIndicator)
  }

  // A side without a pane, while a tab is dragged: let go there, it's that
  // side's pane
  dropZone(side) {
    const zone = h("div", { class: `hidden absolute inset-y-3 ${side === "left" ? "left-3" : "right-3"} z-30 w-28 flex items-center justify-center rounded-lg border-2 border-dashed border-blue-400 bg-blue-50/90 dark:bg-blue-950/80 p-2 text-center text-xs font-medium text-blue-700 dark:text-blue-300`, dataset: { tessEditDropZone: side } }, t(side === "left" ? "Put it in a panel on the left" : "Put it in a panel on the right"))
    zone.addEventListener("dragover", (event) => {
      if (!this.tabDrag) return
      event.preventDefault()
      event.dataTransfer.dropEffect = "move"
      zone.classList.add("bg-blue-100")
    })
    zone.addEventListener("dragleave", () => zone.classList.remove("bg-blue-100"))
    zone.addEventListener("drop", (event) => {
      if (!this.tabDrag) return
      event.preventDefault()
      this.moveTab(this.tabDrag, side, 0)
    })
    return zone
  }

  startTabDrag(event, key) {
    this.tabDrag = key
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", key)
    // A side with no pane takes one; not while the panes are combined
    for (const side of SIDES) this.dropZones[side].classList.toggle("hidden", !!this.arrangement[side].length)
  }

  endTabDrag() {
    this.tabDrag = null
    this.showTabDrop(null)
    for (const zone of Object.values(this.dropZones)) {
      zone.classList.add("hidden")
      zone.classList.remove("bg-blue-100")
    }
  }

  // Puts a tab in a pane, at a place in its row, open there; remembered for
  // the kit. The pane it left opens its first tab, or goes when it has none.
  moveTab(key, side, index) {
    const panel = this.panel
    const arrangement = Object.fromEntries(SIDES.map((each) => [each, this.arrangement[each].filter((other) => other !== key)]))
    arrangement[side].splice(Math.min(index, arrangement[side].length), 0, key)
    this.endTabDrag()
    this.setArrangement(arrangement)
    this.openTabs[side] = key
    this.renderLeftTabs()
    if (panel !== this.panel) this.renderCanvas()
  }

  setArrangement(arrangement) {
    this.arrangement = arrangement
    try {
      localStorage.setItem(`${TABS_KEY}:${this.kit.key}`, JSON.stringify(arrangement))
    } catch {}
    this.applyPanels()
  }

  // The sheet's title bar for a kit without blocks, which has no tabs
  sheetHeader(title) {
    this.sheetTitle ||= h("div", { class: "flex items-center h-12 px-3 border-b border-gray-200 dark:border-gray-700 shrink-0 text-[13px] font-medium" })
    this.sheetTitle.replaceChildren(title, this.sheetClose)
    return this.sheetTitle
  }

  // Shows or hides the panels' sheet on a compact editor
  setSheetOpen(open) {
    if (!this.compact || open === this.sheetOpen) return
    this.sheetOpen = open
    ;(this.hasBlocks ? this.panes.left.element : this.inspectPanel).classList.toggle("hidden", !open)
    this.renderTopBar()
    this.canvas.refresh()
  }

  // Puts the tabs as a preset does: all on the left or the right, or split
  setPanels(panels) {
    if (!PANELS.includes(panels)) return
    const panel = this.panel
    this.setArrangement(this.preset(panels))
    if (panel !== this.panel) this.renderCanvas()
  }

  applyPanels() {
    const panel = this.panel
    this.arrangePanels()
    this.renderTopBar()
    this.renderLeftTabs()
    if (this.canvas && panel !== this.panel) this.renderCanvas()
  }

  // Combines the panels while the editor is narrower than NARROW_WIDTH, and
  // puts them in a sheet while it is narrower than COMPACT_WIDTH.
  observeWidth() {
    if (typeof ResizeObserver === "undefined") return
    this.resizeObserver = new ResizeObserver(([entry]) => {
      const narrow = entry.contentRect.width < NARROW_WIDTH
      const compact = entry.contentRect.width < COMPACT_WIDTH
      if (narrow === this.narrow && compact === this.compact) return
      this.narrow = narrow
      if (compact !== this.compact) this.sheetOpen = false
      this.compact = compact
      this.applyPanels()
      this.applyZoom()
    })
    this.resizeObserver.observe(this.root)
  }

  // The layout in use: a pane on each side ("split"), one on the left or the
  // right, or the sheet; a kit without blocks has Inspect on the right
  get layout() {
    if (!this.hasBlocks) return "split"
    if (this.compact) return "sheet"
    const shown = this.shownPanes
    return shown.length === 2 ? "split" : shown[0]?.side || "left"
  }

  get hasBlocks() {
    return this.kit.blocks !== false
  }

  storedPanels() {
    return this.stored(PANELS_KEY)
  }

  stored(key) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }

  renderAll() {
    this.liquidChecker?.schedule()
    this.renderTopBar()
    this.renderLeftTabs()
    this.tree.render()
    this.inspector.render()
    this.scheduleCanvas()
    this.scheduleOutputs()
  }

  renderTopBar() {
    const toggle = (current, options, onchange) =>
      h(
        "div",
        { class: "flex rounded-lg bg-gray-100 dark:bg-gray-900 p-0.5" },
        options.map(([value, name, title, disabled = false]) =>
          h("button", {
            type: "button",
            title,
            disabled,
            class: `w-8 h-7 flex items-center justify-center rounded-md disabled:opacity-40 disabled:pointer-events-none ${current === value ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-sm" : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"}`,
            html: icon(name),
            onclick: () => onchange(value)
          })
        )
      )

    // A compact editor's top bar scrolls sideways rather than overflow
    this.topBar.classList.toggle("overflow-x-auto", this.compact)
    // replaceChildren would turn a null into the text "null", so only pass real elements.
    this.topBar.replaceChildren(...[
      this.compact ? null : h("span", { class: "font-semibold text-gray-900 dark:text-gray-100 mr-3" }, t(this.kit.name)),
      toggle(this.mode, [["edit", "edit", t("Edit")], ["preview", "eye", this.kit.previewTitle ? t(this.kit.previewTitle) : t("Preview")]], (mode) => this.setMode(mode)),
      this.kit.devices?.length ? toggle(this.device, this.kit.devices.map((device) => [device.key, device.icon, t(device.title)]), (device) => this.setDevice(device)) : null,
      this.breakpointNotice(),
      this.zoomControls(),
      this.translations.enabled ? this.translationLocaleMenu() : null,
      h("div", { class: "flex-1" }),
      // A compact editor shows its panels or not; one without blocks has none to arrange
      this.compact && h("button", { type: "button", title: t(this.sheetOpen ? "Hide panels" : "Show panels"), "aria-pressed": String(this.sheetOpen), class: `${TOOL} ${this.sheetOpen ? "bg-gray-100 dark:bg-gray-700" : ""}`, html: icon("panels-bottom"), onclick: () => this.setSheetOpen(!this.sheetOpen) }),
      this.hasBlocks && !this.compact && toggle(
        this.narrow ? this.layout : this.panels,
        [
          ["left", "panels-left", t("All panels on the left")],
          ["split", "panels-split", t(this.narrow ? "Too narrow to split the panels" : "Blocks on the left, Inspect on the right"), this.narrow],
          ["right", "panels-right", t("All panels on the right")]
        ],
        (panels) => this.setPanels(panels)
      ),
      (this.hasBlocks || this.compact) && h("span", { class: "mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" }),
      h("button", { type: "button", title: t("Undo (⌘Z)"), class: TOOL, disabled: !this.history.canUndo, html: icon("undo"), onclick: () => this.undo() }),
      h("button", { type: "button", title: t("Redo (⇧⌘Z)"), class: TOOL, disabled: !this.history.canRedo, html: icon("redo"), onclick: () => this.redo() }),
      h(
        "button",
        { type: "button", class: "ml-2 flex items-center gap-1.5 h-8 rounded-md bg-gray-900 px-3 text-[13px] font-medium text-white hover:bg-gray-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300", onclick: () => this.openCodeDialog() },
        h("span", { html: icon("export") }),
        t("Code")
      )
    ].filter(Boolean))
  }

  // At a breakpoint but the base, that a change is that breakpoint's and the
  // narrower ones'
  breakpointNotice() {
    const breakpoint = this.breakpoint
    if (!breakpoint || breakpoint === baseBreakpoint(this.kit)) return null
    const title = breakpointsOf(this.kit).find((entry) => entry.key === breakpoint)?.title
    return h(
      "span",
      { class: "ml-1 shrink-0 whitespace-nowrap rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" },
      t("Layout changes apply to %{device} and narrower", { device: t(title) })
    )
  }

  // Which language translations show in on the canvas
  translationLocaleMenu() {
    const current = this.translationLocale || ""
    return h(
      "label",
      { class: "ml-1 flex items-center gap-1 text-gray-500 dark:text-gray-400", title: t("Show translations in") },
      h("span", { html: icon("globe") }),
      h(
        "select",
        {
          class: "h-7 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 py-0 pl-1.5 pr-7 text-xs text-gray-800 dark:text-gray-200",
          "aria-label": t("Show translations in"),
          onchange: (event) => this.setTranslationLocale(event.target.value)
        },
        this.translations.locales.map((locale) => h("option", { value: locale, selected: locale === current }, locale.toUpperCase())),
        h("option", { value: "", selected: current === "" }, t("Keys"))
      )
    )
  }

  // Each pane's tabs, and its open one shown. A tab is dragged to the other
  // pane, or to a side without one, while the panes are side by side.
  renderLeftTabs() {
    if (!this.hasBlocks) return
    const movable = !this.compact && !(this.narrow && this.arrangement.left.length && this.arrangement.right.length)
    for (const pane of this.shownPanes) {
      const open = this.openTab(pane)
      const tabs = pane.keys.map((key) =>
        h(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": String(open === key),
            draggable: movable ? "true" : null,
            title: movable ? t("Drag to move it to another panel") : null,
            dataset: { tessEditTab: key },
            class: `${TAB} ${open === key ? "border-blue-600 dark:border-blue-400 text-blue-700 dark:text-blue-300" : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"}`,
            onclick: () => this.setLeftTab(key),
            ondragstart: (event) => this.startTabDrag(event, key),
            ondragend: () => this.endTabDrag()
          },
          t(this.tab(key).label)
        )
      )
      if (this.compact) tabs.push(this.sheetClose)
      pane.strip.replaceChildren(...tabs)
      for (const key of pane.keys) this.tab(key).element.classList.toggle("hidden", key !== open)
    }
  }

  // The tab open in a pane: the one opened there last, else its first
  openTab(pane) {
    const open = this.openTabs[pane.side]
    if (pane.keys.includes(open)) return open
    if (pane.side !== "left" && pane.keys.includes(this.openTabs.left)) return this.openTabs.left
    return pane.keys[0]
  }

  // Whether a tab is showing in its pane
  isOpen(key) {
    return this.shownPanes.some((pane) => this.openTab(pane) === key)
  }

  // The kit's panel that is open, if one is
  get panel() {
    if (!this.kitPanels.length) return null
    return this.kitPanels.find((panel) => this.isOpen(panel.key))?.key || null
  }

  // Opens a tab in the pane it is in
  setLeftTab(key) {
    const pane = this.shownPanes.find((each) => each.keys.includes(key))
    if (!pane) return
    const panel = this.panel
    this.openTabs[pane.side] = key
    this.renderLeftTabs()
    // The canvas is told which of the kit's panels is open, so it draws again when that changes
    if (panel !== this.panel) this.renderCanvas()
  }

  // --- zoom -------------------------------------------------------------------------

  // Out, the zoom (which fits the canvas, or back to 100%), and in
  zoomControls() {
    const percent = `${Math.round(this.zoom * 100)}%`
    return h(
      "div",
      { class: "ml-1 flex items-center rounded-lg bg-gray-100 dark:bg-gray-900 p-0.5" },
      h("button", { type: "button", title: t("Zoom out (⌘−)"), class: "w-7 h-7 flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 disabled:opacity-40", disabled: this.zoom <= MIN_ZOOM, html: icon("minus"), onclick: () => this.zoomBy(-1) }),
      h("button", { type: "button", title: t(this.zoom === 1 ? "Fit the canvas (⇧1)" : "Back to 100% (⌘0)"), "aria-label": t("Zoom"), dataset: { tessEditZoom: "" }, class: "h-7 min-w-12 px-1 rounded-md text-xs tabular-nums text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100", onclick: () => (this.zoom === 1 ? this.zoomToFit() : this.setZoom(1)) }, percent),
      h("button", { type: "button", title: t("Zoom in (⌘+)"), class: "w-7 h-7 flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 disabled:opacity-40", disabled: this.zoom >= MAX_ZOOM, html: icon("plus"), onclick: () => this.zoomBy(1) })
    )
  }

  // To the next step in or out
  zoomBy(direction) {
    const next = direction > 0 ? ZOOMS.find((zoom) => zoom > this.zoom + 0.001) : [...ZOOMS].reverse().find((zoom) => zoom < this.zoom - 0.001)
    this.setZoom(next ?? this.zoom)
  }

  // Zooms the canvas, keeping the point `at` (in the canvas's viewport) where
  // it is; without it, the top left of what shows
  setZoom(zoom, { at = null } = {}) {
    zoom = Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 100) / 100
    if (zoom === this.zoom) return
    const win = this.frame.contentWindow
    const before = this.zoom
    const point = at || { x: 0, y: 0 }
    const scroll = win ? { x: win.scrollX + point.x, y: win.scrollY + point.y } : null
    this.zoom = zoom
    this.applyZoom()
    if (scroll) win.scrollTo(scroll.x - (point.x * before) / zoom, scroll.y - (point.y * before) / zoom)
    this.renderTopBar()
  }

  // The whole canvas in view, at most at 100%
  zoomToFit() {
    const doc = this.frame.contentDocument
    if (!doc?.body) return
    const range = doc.createRange()
    range.selectNodeContents(doc.body)
    const content = range.getBoundingClientRect()
    const win = this.frame.contentWindow
    const width = Math.max(content.width, 1) + 32
    const height = Math.max(content.bottom + win.scrollY, 1) + 16
    const box = this.frameWrap.parentElement.getBoundingClientRect()
    const device = this.deviceWidth
    const fit = Math.min(1, (device || box.width) / width, box.height / height)
    this.setZoom(Math.floor(fit * 20) / 20)
    win.scrollTo(0, 0)
  }

  // The iframe at the size that, scaled, fills its place: what's in it lays
  // out in a viewport as much larger (or smaller) as it is zoomed out (or in)
  applyZoom() {
    const zoom = this.zoom
    const scaled = zoom !== 1
    Object.assign(this.frame.style, { width: scaled ? `${100 / zoom}%` : "", height: scaled ? `${100 / zoom}%` : "", transform: scaled ? `scale(${zoom})` : "" })
    const width = this.deviceWidth
    this.frameWrap.style.width = width ? `${width * zoom}px` : ""
    this.canvas?.refresh()
  }

  // The device's width in pixels, when it has one (mobile, 375px)
  get deviceWidth() {
    const width = this.kit.devices?.find((option) => option.key === this.device)?.width
    return width ? parseFloat(width) : null
  }

  setMode(mode) {
    this.stopEditing()
    this.mode = mode
    this.renderTopBar()
    this.renderCanvas()
  }

  // The breakpoint the canvas shows, which Inspect edits: the device, in a
  // kit with breakpoints; null in one without
  get breakpoint() {
    return breakpointsOf(this.kit).length ? this.device : null
  }

  setDevice(device) {
    if (device === this.device) return
    this.stopEditing()
    this.device = device
    // A device without a width (desktop) fills the canvas area; one with a
    // width (mobile, 375px) shows a full-height frame in the middle of it.
    const width = this.deviceWidth
    this.applyZoom()
    this.frameWrap.classList.toggle("shadow-sm", !!width)
    this.main.classList.toggle("px-4", !!width)
    this.renderTopBar()
    // The canvas renders the device it's told, and Inspect shows its values
    this.inspector.render()
    this.renderCanvas()
    setTimeout(() => this.canvas.refresh(), 250)
  }

  // --- rendering --------------------------------------------------------------

  // Runs one of the kit's renderings, which may go to the server (a kit that
  // compiles there). A newer run on the same channel aborts the older one, which
  // then resolves to null.
  async run(channel, render) {
    this.requests[channel]?.abort()
    const request = (this.requests[channel] = new AbortController())
    const result = await render({ compileUrl: this.compileUrlValue, signal: request.signal, options: this.options, element: this.element, device: this.device })
    return request.signal.aborted ? null : result
  }

  async renderCanvas() {
    if (this.editingId) return
    const result = await this.run("canvas", (options) => this.kit.canvas(this.doc, { ...options, editor: this.mode === "edit", panel: this.panel }))
    if (!result || this.editingId) return
    // A canvas the host renders can give the values it has
    if (result.values) this.values.set(result.values)
    this.showErrors(result.errors)
    // Without HTML the canvas keeps the last document that rendered.
    if (result.html !== null) this.canvas.write(result.html, this.mode)
  }

  showErrors(errors) {
    this.errorBar.textContent = errors.length ? `${t(this.kit.errors, { name: t(this.kit.name) })}: ${errors.join("; ")}` : ""
    this.errorBar.classList.toggle("hidden", !errors.length)
  }

  // A submit while the outputs are still to be written, or being written,
  // waits for them and then goes on, so the form sends the document as it
  // is, also right after a change
  beforeSubmit(event) {
    if (this.resubmitting || (!this.scheduleOutputs.pending() && !this.writing)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    const submitter = event.submitter
    // Submitted again in a task of its own: during this submit event's, the
    // browser ignores it
    Promise.resolve(this.scheduleOutputs.flush() || this.writing).then(() => setTimeout(() => {
      this.resubmitting = true
      try {
        this.form.requestSubmit(submitter?.form === this.form ? submitter : undefined)
      } finally {
        this.resubmitting = false
      }
    }))
  }

  // The input of an output (jsonInput, htmlInput, …): a target named after
  // it, which isn't declared, as a kit has outputs of its own
  outputInput(name) {
    const target = `${name}Input`
    return [...this.element.querySelectorAll(`[data-${this.identifier}-target]`)].find((element) => element.getAttribute(`data-${this.identifier}-target`).split(/\s+/).includes(target))
  }

  writeOutputs() {
    const writing = (this.writing = this.write().finally(() => {
      if (this.writing === writing) this.writing = null
    }))
    return writing
  }

  async write() {
    this.loadTranslations()
    const json = JSON.stringify(this.doc)
    const result = await this.run("outputs", (options) => this.kit.outputs(this.doc, options))
    if (!result) return
    const outputs = { json, ...result.outputs }
    for (const [name, value] of Object.entries(outputs)) {
      const input = this.outputInput(name)
      if (input) input.value = value
    }
    this.dispatch("change", { detail: { ...outputs, errors: result.errors, document: this.doc } })
  }

  // Applies a change to the document as one undo step.
  commit(mutate, { coalesce = null, skipInspector = false } = {}) {
    const before = JSON.stringify(this.doc)
    mutate(this.doc)
    if (JSON.stringify(this.doc) === before) return
    this.history.record(before, coalesce)
    this.liquidChecker?.schedule()
    this.renderTopBar()
    this.tree.render()
    if (!skipInspector) this.inspector.render()
    this.scheduleCanvas()
    this.scheduleOutputs()
  }

  // --- selection and editing ---------------------------------------------------

  // `reveal` (a click on the canvas) opens the Inspect tab in its pane, and
  // the sheet on a compact editor.
  select(id, { reveal = false } = {}) {
    if (reveal && this.hasBlocks && !this.isOpen("inspect")) this.setLeftTab("inspect")
    if (reveal) this.setSheetOpen(true)
    if (this.editingId && this.editingId !== id) this.stopEditing()
    if (!find(this.doc, id)) id = this.doc.id
    if (this.selectedId === id) return
    this.selectedId = id
    for (const node of ancestors(this.doc, id)) this.tree.collapsed.delete(node.id)
    this.tree.render()
    this.inspector.render()
    this.canvas.refresh()
  }

  selectParent() {
    const parent = find(this.doc, this.selectedId)?.parent
    if (parent) this.select(parent.id)
  }

  // A responsive field's value at the breakpoint the canvas shows (its own,
  // so typing on Phone doesn't join a change on Desktop); any other's as it is
  setValue(id, key, value, { coalesce = true } = {}) {
    if (!this.canEditField(id, key)) return
    if (this.editingId) this.stopEditing()
    const breakpoint = this.responsiveBreakpoint(id, key)
    if (breakpoint) {
      this.commit((doc) => setValueAt(doc, id, key, breakpoint, value, this.kit), { coalesce: coalesce ? `${id}:${breakpoint}:${key}` : null, skipInspector: true })
      return
    }
    this.commit((doc) => setValue(doc, id, key, value), { coalesce: coalesce ? `${id}:${key}` : null, skipInspector: true })
  }

  // A responsive field's own value at the current breakpoint taken away, so
  // it inherits again: an undo step of its own
  resetValue(id, key) {
    const breakpoint = this.responsiveBreakpoint(id, key)
    if (!breakpoint || !this.canEditField(id, key)) return
    if (this.editingId) this.stopEditing()
    this.commit((doc) => resetAt(doc, id, key, breakpoint))
  }

  // The breakpoint a change to this field is for: the current one when the
  // field is responsive and that isn't the base, else null (the field itself)
  responsiveBreakpoint(id, key) {
    const breakpoint = this.breakpoint
    if (!breakpoint || breakpoint === baseBreakpoint(this.kit)) return null
    const node = find(this.doc, id)?.node
    const fields = fieldsFor(node && getBlock(node.type), this.kit).flatMap((group) => group.fields || [])
    return fields.some((field) => field.key === key && field.responsive) ? breakpoint : null
  }

  duplicate(id) {
    if (!this.isFree(id)) return
    let copy
    this.commit((doc) => (copy = duplicate(doc, id)))
    if (copy) this.select(copy.id)
  }

  remove(id) {
    const hit = find(this.doc, id)
    if (!hit?.parent || !this.isFree(id)) return
    this.stopEditing()
    this.commit((doc) => remove(doc, id))
    const siblings = hit.parent.children
    this.select(siblings[Math.min(hit.index, siblings.length - 1)]?.id || hit.parent.id)
  }

  // Edits an inline part of a block on the canvas: the one with this key,
  // or its first (see `inline` in core/registry.js)
  startEditing(id, key = null) {
    const hit = find(this.doc, id)
    const part = hit && (key ? inlinePart(hit.node.type, key) : inlineParts(hit.node.type)[0])
    if (!part || this.mode !== "edit" || !this.canEditField(id, part.key)) return
    if (this.editingId === id && this.editingPart?.key === part.key) return
    this.stopEditing()
    this.select(id)
    const container = this.canvas.textContainer(id, part.key)
    if (!container) return
    this.editingId = id
    this.editingPart = part
    this.editSnapshot = JSON.stringify(this.doc)
    const update = (value) => {
      setValue(this.doc, id, part.key, value)
      this.tree.render()
      this.canvas.refresh()
      this.scheduleOutputs()
      this.liquidChecker?.schedule()
    }
    if (part.plain) this.textEditing.startPlain(container, getValue(hit.node, part.key), update, () => this.stopEditing())
    else this.textEditing.start(container, getValue(hit.node, part.key), update, { scope: liquidScope(this.doc, id), problems: () => this.liquidChecker?.field(id, part.key) })
    this.canvas.refresh()
  }

  stopEditing() {
    if (!this.editingId) return
    this.textEditing.stop()
    this.editingId = null
    this.editingPart = null
    if (this.editSnapshot !== JSON.stringify(this.doc)) this.history.record(this.editSnapshot)
    this.editSnapshot = null
    this.renderTopBar()
    this.inspector.render()
    this.renderCanvas()
  }

  undo() {
    this.stopEditing()
    const snapshot = this.history.undo(JSON.stringify(this.doc))
    if (snapshot) this.restore(snapshot)
  }

  redo() {
    this.stopEditing()
    const snapshot = this.history.redo(JSON.stringify(this.doc))
    if (snapshot) this.restore(snapshot)
  }

  restore(snapshot) {
    this.doc = JSON.parse(snapshot)
    if (!find(this.doc, this.selectedId)) this.selectedId = this.doc.id
    this.renderAll()
  }

  // --- adding and moving blocks ------------------------------------------------

  startDrag(drag) {
    if (drag.kind === "move" && !this.isFree(drag.id)) return
    this.closeMenu()
    if (this.editingId) this.stopEditing()
    // Out of the way of the canvas it goes onto
    if (drag.kind !== "move") this.setSheetOpen(false)
    this.drag = drag
    this.canvas.setHover(null)
  }

  endDrag() {
    this.drag = null
    this.canvas.hideIndicator()
    this.tree.clearMarker()
  }

  // `at` is where in a free layout (ui/free_layout.js) it was let go: { x, y }
  drop(drag, parentId, index, at = null) {
    if (!drag || !this.canFill(parentId) || (drag.kind === "move" && !this.isFree(drag.id))) return
    if (drag.kind === "source") {
      this.insertFromSource(drag.source, drag.item, { parentId, index, at })
    } else if (drag.kind === "new") {
      const node = placed(createFromPalette(drag.key, this.kit.key), at)
      this.commit((doc) => insert(doc, parentId, index, node))
      this.select(node.id)
    } else {
      this.commit((doc) => {
        move(doc, drag.id, parentId, index)
        if (at) placed(find(doc, drag.id).node, at)
      })
      this.select(drag.id)
    }
  }

  // The drop hook of a kit's panel that takes what's dragged (by its
  // dataTransfer types), if one does (see core/registry.js, a panel's drop)
  dropHook(dataTransfer) {
    const types = [...(dataTransfer?.types || [])]
    return this.kitPanels.map((panel) => panel.drop).find((drop) => drop?.types?.some((type) => types.includes(type))) || null
  }

  // Something from a kit's panel let go on the canvas at a target (ui/canvas.js's
  // panelTarget): the hook's onDrop says what it does, { values } set on the
  // block it replaces or { insert: node } put there, as one undo step. The
  // data is read while dropping; what onDrop returns may be a promise.
  async dropFromPanel(hook, dataTransfer, target) {
    const node = target.replace ? find(this.doc, target.replace)?.node : null
    const before = JSON.stringify(this.doc)
    let result
    try {
      result = await hook.onDrop(dataTransfer, { node, replace: target.replace || null, parentId: target.parentId ?? null, index: target.index ?? null, at: target.at || null, editor: this })
    } catch (error) {
      this.flash(error.message)
      return
    }
    // A promise that settles after the document changed doesn't apply: where
    // it was dropped may no longer be there
    if (!result || JSON.stringify(this.doc) !== before) return
    if (target.replace && result.values) {
      if (!find(this.doc, target.replace)) return
      this.place(target.replace, result.values)
      this.select(target.replace)
    } else if (!target.replace && result.insert) {
      this.insertNode(result.insert, { parentId: target.parentId, index: target.index, at: target.at })
    }
  }

  // Puts a new block in a parent at an index (in a free layout at `at`, { x, y })
  // as one undo step and selects it; null when it can't go there (a lock, the
  // blocks allowed, or a block in it that doesn't fit)
  insertNode(node, { parentId = this.doc.id, index = null, at = null } = {}) {
    const parent = find(this.doc, parentId)?.node
    if (!parent || !node?.type || !this.canInsert(parentId, node.type) || misfit(node, accepted(this.doc, parentId, { moving: true }))) return null
    placed(node, at)
    this.commit((doc) => insert(doc, parentId, index ?? parent.children.length, node))
    this.select(node.id)
    return node
  }

  // Sets several values of a block as one undo step, such as its x and y
  // when it is dragged in a free layout; a run of them on the same block
  // (arrow-key nudges) as one, with `coalesce`
  place(id, values, { coalesce = null } = {}) {
    const editable = Object.entries(values).filter(([key, value]) => key && key !== "undefined" && value !== undefined && this.canEditField(id, key))
    if (!editable.length) return
    if (this.editingId) this.stopEditing()
    this.commit((doc) => editable.forEach(([key, value]) => setValue(doc, id, key, value)), { coalesce })
  }

  // Moves the selection in a free layout by whole units
  nudge(dx, dy) {
    const child = freeChild(this.doc, this.selectedId)
    if (!child || !this.isFree(child.node.id)) return false
    const { node } = child
    this.place(node.id, { "data.x": number(node.data?.x) + dx, "data.y": number(node.data?.y) + dy }, { coalesce: `${node.id}:nudge` })
    return true
  }

  insertAt(key, parentId, index) {
    if (!this.canFill(parentId)) return
    const node = createFromPalette(key, this.kit.key)
    this.commit((doc) => insert(doc, parentId, index, node))
    this.select(node.id)
    this.isOpen("layers") && this.tree.render()
  }

  // Clicking a tile: add inside the selection when it fits, otherwise after the
  // nearest ancestor that fits, otherwise at the end of the root, or with a
  // lock, at the end of the first unlocked block it fits in, or without one,
  // at the end of the last block it fits in (a form's last page, say).
  addFromPalette(key) {
    const type = itemType(key)
    const place = this.placeFor((parentId) => this.accepted(parentId).includes(type))
    if (place) return this.insertAt(key, place.parentId, place.index)
    const definition = getBlock(type)
    if (definition?.unique && findType(this.doc, type)) return this.flash(t("There is a %{name} already; a document has one.", { name: t(definition.name) }))
    this.flash(t("%{name} doesn't fit anywhere yet. Add a block it goes in first, or drag it onto the canvas.", { name: t(definition?.name) || key }))
  }

  // Where a click on a tile adds a block, for blocks that `fits` a parent
  placeFor(fits) {
    const chain = [find(this.doc, this.selectedId)?.node || this.doc, ...ancestors(this.doc, this.selectedId)]
    if (fits(chain[0].id)) return { parentId: chain[0].id, index: chain[0].children.length }
    for (let i = 0; i < chain.length - 1; i++) {
      if (fits(chain[i + 1].id)) return { parentId: chain[i + 1].id, index: chain[i + 1].children.indexOf(chain[i]) + 1 }
    }
    if (fits(this.doc.id)) return { parentId: this.doc.id, index: this.doc.children.length }
    if (this.lock) {
      let target = null
      walk(this.doc, (node) => {
        if (target) return false
        if (this.lock.except.includes(node.type) && fits(node.id)) target = node
      })
      if (target) return { parentId: target.id, index: target.children.length }
      return null
    }
    let last = null
    walk(this.doc, (node) => {
      if (fits(node.id)) last = node
    })
    return last ? { parentId: last.id, index: last.children.length } : null
  }

  // Inserts what a palette source's tile creates (see core/registry.js) at a
  // place, or where a click on a tile would add it
  async insertFromSource(source, item, { parentId, index, at = null } = {}) {
    let node
    try {
      node = placed(await source.create(item, this), at)
    } catch (error) {
      this.flash(error.message)
      return null
    }
    const name = t(item.label || getBlock(node.type)?.name) || t("This")
    const fits = (id) => this.canFill(id) && !misfit(node, accepted(this.doc, id, { moving: true }))
    const place = parentId ? { parentId, index } : this.placeFor(fits)
    if (!place || !fits(place.parentId)) {
      const type = place && misfit(node, accepted(this.doc, place.parentId, { moving: true }))
      this.flash(type && type !== node.type ? t("%{name} can't go here: its %{type} blocks don't fit.", { name, type: t(getBlock(type)?.name) || type }) : t("%{name} doesn't fit here. Select where it goes first, or drag it onto the canvas.", { name }))
      return null
    }
    this.commit((doc) => insert(doc, place.parentId, place.index, node))
    this.select(node.id)
    return node
  }

  openInsertMenu(parentId, index, rect) {
    const allowed = this.accepted(parentId)
    const items = this.paletteItems().filter((item) => allowed.includes(item.type))
    if (!items.length) return this.closeMenu()
    this.showMenu(`${parentId}:${index}`, "insert", t("Add block"), rect,
      items.map((item) => ({ label: t(item.label), icon: icon(item.icon), action: () => this.insertAt(item.key, parentId, index) })))
  }

  // A cell's rows and columns (core/table.js), as on the Cell in Inspect, and
  // wrapping its row in a Loop or Condition, selected to fill in
  openTableMenu(cellId, rect) {
    const at = position(this.doc, cellId)
    if (!at) return
    const rowParent = find(this.doc, at.row.id)?.parent
    const change = (mutate) => () => {
      let next = null
      this.commit((doc) => (next = mutate(doc, cellId)))
      if (next) this.select(next.id)
    }
    const entries = [
      { label: t("Add row above"), action: change((doc, id) => addRow(doc, id, "above")) },
      { label: t("Add row below"), action: change((doc, id) => addRow(doc, id, "below")) },
      { label: t("Add column left"), action: change((doc, id) => addColumn(doc, id, "left")) },
      { label: t("Add column right"), action: change((doc, id) => addColumn(doc, id, "right")) },
      { label: t("Delete row"), disabled: rows(at.table).length < 2, action: change(deleteRow) },
      { label: t("Delete column"), disabled: columnCount(at.table) < 2, action: change(deleteColumn) }
    ]
    for (const type of ["loop", "condition"]) {
      if (!rowParent || !this.allows(type) || !this.accepted(rowParent.id).includes(type)) continue
      entries.push({ label: t(type === "loop" ? "Repeat the row in a Loop" : "Show the row in a Condition"), icon: icon(type), separator: entries.every((entry) => !entry.separator), action: change((doc, id) => wrapRow(doc, id, type)) })
    }
    this.showMenu(`table:${cellId}`, "table", t("Rows and columns"), rect, entries)
  }

  // A menu below (or above) `rect`, in the page's coordinates; a second click
  // on what opened it (`anchor`) closes it. Its mousedown already closed it
  // as an outside click, so that's checked too.
  showMenu(anchor, kind, title, rect, entries) {
    const closed = this.menuClosed
    if (this.menu?.dataset.anchor === anchor || (closed?.anchor === anchor && Date.now() - closed.at < 500)) {
      this.closeMenu()
      this.menuClosed = null
      return
    }
    this.closeMenu()
    this.menu = h(
      "div",
      { class: "fixed z-50 w-56 max-h-80 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-1 shadow-lg", role: "menu", "data-anchor": anchor, "data-tess-edit-menu": kind },
      h("div", { class: "px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400" }, title),
      entries.flatMap((entry) => [
        ...(entry.separator ? [h("div", { class: "my-1 border-t border-gray-200 dark:border-gray-700" })] : []),
        h(
          "button",
          {
            type: "button",
            role: "menuitem",
            disabled: !!entry.disabled,
            class: "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-gray-700 dark:text-gray-300 hover:bg-blue-50 dark:hover:bg-blue-900/40 hover:text-blue-700 dark:hover:text-blue-300 disabled:opacity-40 disabled:pointer-events-none",
            onclick: () => {
              this.closeMenu()
              entry.action()
            }
          },
          ...(entry.icon ? [h("span", { class: "text-gray-400 dark:text-gray-500", html: entry.icon })] : []),
          entry.label
        )
      ])
    )
    document.body.append(this.menu)
    const width = 224
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8)
    const below = rect.bottom + 6
    const height = Math.min(this.menu.offsetHeight, 320)
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : below
    Object.assign(this.menu.style, { left: `${left}px`, top: `${top}px` })
  }

  closeMenu({ outside = false } = {}) {
    if (this.menu && outside) this.menuClosed = { anchor: this.menu.dataset.anchor, at: Date.now() }
    this.menu?.remove()
    this.menu = null
  }

  flash(message) {
    const note = h("div", { class: "absolute bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-md bg-gray-900 px-3 py-2 text-xs text-white shadow-lg dark:bg-gray-700 dark:ring-1 dark:ring-white/10" }, message)
    this.root.append(note)
    setTimeout(() => note.remove(), 3500)
  }

  // --- keyboard -----------------------------------------------------------------

  onKeyup(event) {
    if (event.code === "Space") this.canvas.pan.setReady(false)
  }

  onKeydown(event) {
    const target = event.target
    const typing = target.closest?.("input, textarea, select, [contenteditable='true']")
    // A text field undoes its own typing; a select, a checkbox or a button has
    // no undo of its own, so ⌘Z there is the editor's
    const ownUndo = target.closest?.("textarea, [contenteditable='true'], input:not([type=checkbox], [type=radio], [type=file], [type=button], [type=submit], [type=range], [type=color])")
    const mod = event.metaKey || event.ctrlKey

    if (this.menu && event.key === "Escape") {
      event.preventDefault()
      this.closeMenu()
      return
    }
    // Tab to the next cell of a table (Shift+Tab to the one before), from the
    // text being edited in one or the block selected in one; unless the
    // variable menu took it
    if (event.key === "Tab" && !mod && !event.altKey && !event.defaultPrevented && (this.editingId || !typing) && this.tabToCell(event.shiftKey)) {
      event.preventDefault()
      return
    }
    if (this.editingId) {
      if (event.key === "Escape") {
        event.preventDefault()
        this.stopEditing()
      }
      return
    }
    // Zoom, also while typing in a field: ⌘+ and ⌘− in steps, ⌘0 back to 100%
    if (mod && !event.altKey && ["=", "+", "-", "0"].includes(event.key)) {
      event.preventDefault()
      event.key === "0" ? this.setZoom(1) : this.zoomBy(event.key === "-" ? -1 : 1)
      return
    }
    if (mod && !event.altKey && !ownUndo && ["z", "y"].includes(event.key.toLowerCase())) {
      event.preventDefault()
      event.shiftKey || event.key.toLowerCase() === "y" ? this.redo() : this.undo()
      return
    }
    if (typing) return
    // Space held: the canvas is dragged around (Pan, ui/canvas.js)
    if (event.code === "Space" && !mod && !event.altKey) {
      event.preventDefault()
      this.canvas.pan.setReady(true)
      return
    }
    if (event.shiftKey && !mod && !event.altKey && event.code === "Digit1") {
      event.preventDefault()
      this.zoomToFit()
    } else if (mod && event.key.toLowerCase() === "d") {
      event.preventDefault()
      if (this.selectedId !== this.doc.id) this.duplicate(this.selectedId)
    } else if (event.key === "Delete" || event.key === "Backspace") {
      if (this.selectedId !== this.doc.id) {
        event.preventDefault()
        this.remove(this.selectedId)
      }
    } else if (event.key === "Enter" && inlineParts(find(this.doc, this.selectedId)?.node.type).length) {
      event.preventDefault()
      this.startEditing(this.selectedId)
    } else if (event.key === "Escape") {
      this.closeMenu()
      this.selectParent()
    } else if (ARROWS[event.key]) {
      const [dx, dy] = ARROWS[event.key].map((step) => step * (event.shiftKey ? 10 : 1))
      if (this.nudge(dx, dy)) event.preventDefault()
    }
  }

  // Edits the next cell's first text, or selects the cell when it has none;
  // from the last cell it adds a row and goes to its first, once the canvas
  // has it. False when the block isn't in a table's cell, or there's no cell
  // before the first
  tabToCell(backwards) {
    const id = this.editingId || this.selectedId
    const cell = id && cellOf(this.doc, id)
    if (!cell) return false
    let next = nextCell(this.doc, cell.id, { backwards })
    const added = !next && !backwards
    if (added) {
      this.stopEditing()
      this.commit((doc) => addRow(doc, cell.id, "below") && (next = nextCell(doc, cell.id)))
    }
    if (!next) return false
    let text = null
    walk(next, (node) => {
      if (text) return false
      const part = node !== next && inlineParts(node.type)[0]
      if (part && this.canEditField(node.id, part.key)) text = node
    })
    if (!text) {
      this.select(next.id)
    } else if (added) {
      this.select(text.id)
      this.scheduleCanvas.cancel()
      this.renderCanvas().then(() => this.selectedId === text.id && this.startEditing(text.id))
    } else {
      this.startEditing(text.id)
    }
    return true
  }

  // --- code dialog ----------------------------------------------------------------

  async openCodeDialog(tab = "json") {
    this.stopEditing()
    const { json, errors, ...outputs } = await this.export()
    const contents = { json: JSON.stringify(JSON.parse(json), null, 2), ...outputs }
    const textarea = h("textarea", { class: "flex-1 w-full resize-none rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-3 font-mono text-xs text-gray-800 dark:text-gray-200 outline-none focus:border-blue-500", spellcheck: false })
    const status = h("span", { class: "text-xs text-gray-500 dark:text-gray-400" })
    const tabs = h("div", { class: "flex gap-1" })
    const apply = h("button", { type: "button", class: "rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700", onclick: () => {
      try {
        this.setDocument(textarea.value)
        close()
      } catch (error) {
        status.textContent = error.message
        status.className = "text-xs text-red-600 dark:text-red-400"
      }
    } }, t("Load this JSON"))

    const show = (key) => {
      tab = key
      textarea.value = contents[key]
      // Loading JSON could replace locked parts, so a locked editor only shows it.
      const loadable = key === "json" && !this.lock
      textarea.readOnly = !loadable
      apply.classList.toggle("hidden", !loadable)
      status.className = "text-xs text-gray-500 dark:text-gray-400"
      status.textContent =
        key === "json" ? t(this.lock ? "The document. Parts of it are locked, so it can't be loaded here." : "The document. Edit and load it, or paste one in.") : key === "html" && errors.length ? `${t(this.kit.errors, { name: t(this.kit.name) })}: ${errors.join("; ")}` : t(this.kit.notes?.[key]) || ""
      tabs.replaceChildren(
        ...Object.keys(contents).map((name) =>
          h("button", { type: "button", class: `rounded-md px-3 py-1.5 text-xs font-medium ${name === tab ? "bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900" : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"}`, onclick: () => show(name) }, name.toUpperCase())
        )
      )
    }

    const close = () => dialog.remove()
    const download = () => {
      const blob = new Blob([textarea.value], { type: tab === "json" ? "application/json" : tab === "html" ? "text/html" : "text/plain" })
      const link = h("a", { href: URL.createObjectURL(blob), download: `${this.kit.key}.${tab}` })
      link.click()
      URL.revokeObjectURL(link.href)
    }

    const dialog = h(
      "div",
      { class: "absolute inset-0 z-40 flex items-center justify-center bg-gray-900/40 dark:bg-black/60 p-6", onmousedown: (event) => event.target === dialog && close(), onkeydown: (event) => event.key === "Escape" && close() },
      h(
        "div",
        { class: "flex h-full max-h-[720px] w-full max-w-4xl flex-col gap-3 rounded-xl bg-white dark:bg-gray-800 p-4 shadow-xl" },
        h("div", { class: "flex items-center gap-3" }, tabs, status, h("button", { type: "button", class: "ml-auto " + TOOL, title: t("Close"), html: icon("close"), onclick: close })),
        textarea,
        h(
          "div",
          { class: "flex items-center justify-end gap-2" },
          h("button", { type: "button", class: "rounded-md border border-gray-300 dark:border-gray-600 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700", onclick: () => navigator.clipboard?.writeText(textarea.value).then(() => (status.textContent = t("Copied."))) }, t("Copy")),
          h("button", { type: "button", class: "rounded-md border border-gray-300 dark:border-gray-600 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700", onclick: download }, t("Download")),
          apply
        )
      )
    )
    show(tab)
    this.root.append(dialog)
    textarea.focus()
  }
}
