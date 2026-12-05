// The block registry. Every block, built-in or added by a host app, is one
// definition registered here:
//
//   registerBlock({
//     type: "product",                 // stored in the document JSON
//     name: "Product",                 // shown in Layers, Inspect and on the canvas
//     icon: "image",                   // a built-in icon name, or SVG markup for a 24×24 viewBox
//     roles: ["content"],              // where it may be placed, see below
//     accepts: undefined,              // roles it takes as children, "inherit", or undefined for a leaf
//     defaults: () => ({ attributes: {}, data: {} }),
//     fields: [{ title: "Product", fields: [{ key: "data.sku", label: "SKU", type: "text" }] }],
//                                      // a field's visible: (node, editor) => boolean shows it only when it applies,
//                                      // and a group only when one of its fields does;
//                                      // imageField(key, label, idKey) (core/media.js) makes an image field;
//                                      // a "code" field takes language: "html" (default) or "css"
//     hint: "Shown at the top of Inspect.",
//     label: (node) => `Product · ${node.data.sku}`,   // optional, for Layers and the canvas
//     richText: "data.content",        // optional: a Tiptap JSON value edited on the canvas by double-click,
//                                      // on the block's own element; the shorthand of one inline part
//     inline: [{ key: "data.label", plain: true }, { key: "data.description" }],
//                                      // optional: the parts edited on the canvas, each on the element
//                                      // its render marks with data-tess-edit-field="<key>" in the
//                                      // editor, so the rest of the block stays as it is. A plain part
//                                      // is one line of text, a string; the others are Tiptap JSON
//     palette: [{ key, label, icon, category, create: ({ createNode }) => node }],  // optional
//     kits: ["note"],                  // the kits it is part of, default none: a kit takes it
//                                      // in with extendBlock, and its render hook
//     unique: true,                    // optional: at most one per document, like Content
//     layout: "free",                  // optional, on a container: its children are placed by
//                                      // data.x and data.y, dragged on the canvas (ui/free_layout.js)
//     resize: { width: "data.width", height: "data.height" },
//                                      // optional, in a free layout: the keys of its size, for a resize handle
//     resizeChildren: { width: "data.width" },
//                                      // optional, on a free container: the same for all of its children,
//                                      // or a function of the child; unit: "mm" keeps sizes as "52mm"
//     render: { note: (node, ctx) => "<div …>" } // one per kit it is part of, named after
//                                      // the kit's key (or what its kit's renderer calls)
//   })
//
// Roles: "body" (inside a kit's root, or an email's wrapper: sections),
// "column" (inside a section), "content" (inside a column, or wherever a
// kit's own containers take it), and "row" (inside a table) and "cell"
// (inside a row), see blocks/table.js. A
// container accepts the roles in its `accepts`; Loop and Condition use
// "inherit" and accept what their nearest other container accepts.
//
// Without a `palette`, a block with a `category` gets one tile in the Blocks
// panel; `palette: []` gives it none. Registering a type again replaces it.
//
// Kits: what the editor makes. A kit has its own root block and the blocks
// that name it in their `kits`, and decides what the canvas shows and what
// the editor outputs:
//
//   registerKit({
//     key: "note",                     // data-tess-edit-kit-value; blocks name it in `kits`
//     name: "Note",                    // shown in the top bar
//     root: "note",                    // the type of its root block, unique to the kit
//     aliases: ["page"],               // optional: root types its documents had before,
//                                      // loaded as the kit's root
//     starter: () => doc,              // optional: the sample document
//     devices: [{ key, icon, title, width }],  // optional: canvas widths in the top bar
//     breakpoints: [{ key, icon, title, width, max }],
//                                      // optional, instead of devices (which they become): the
//                                      // widths the document is designed for, widest first, the
//                                      // first being the base. Fields with `responsive: true` get
//                                      // a value per breakpoint (core/responsive.js) and every
//                                      // block but the root and Content a Hidden field (fieldsFor)
//     startsAt: { "attributes.columns": { phone: "1" } },
//                                      // optional, with breakpoints: where a responsive field starts
//                                      // again, the value it has at that breakpoint unless it has its
//                                      // own there, instead of the wider one's; narrower ones take it
//                                      // from there (core/responsive.js)
//     previewTitle: "…",               // the Preview button's title
//     canvas: async (doc, { editor, compileUrl, signal, options, element, panel, device }) => ({ html, errors }),
//                                      // the canvas's HTML, with the tess-<id> and tessph-<id>
//                                      // classes when editor is true; null when aborted.
//                                      // options are the editor's (data-tess-edit-options-value),
//                                      // such as fonts and colors ([{ name, value, preview }]) for the fields,
//                                      // element its element, for a kit that reads its page;
//                                      // a link with data-tess-open opens in a new tab
//                                      // panel is the key of the kit's panel that is open, or null
//                                      // device is the key of the device (breakpoint) the canvas
//                                      // shows, or null; it's rendered again when that changes
//     outputs: async (doc, { compileUrl, signal, options, element, device }) => ({ outputs: { html: "…" }, errors }),
//                                      // what the editor stores besides the JSON (the inputs,
//                                      // the change event and the Code dialog); null when aborted.
//                                      // What it stores mustn't depend on device: outputs aren't
//                                      // made again when the device changes
//     palette: ["text", "heading"],    // optional: the order of the Blocks panel's tiles,
//                                      // by key; tiles it leaves out follow in registration order
//     blocks: false,                   // optional: a kit of its root alone, such as a text
//                                      // message, has no Blocks and Layers panels
//     panels: [{ key: "test", label: "Test", render: (element, editor) => {} }],
//                                      // optional: panels of the kit's own, a tab each after
//                                      // Layers (and Inspect, when it is a tab), each with,
//                                      // optionally, visible: (editor) => false to leave it out
//                                      // of an editor (decided once, when it's built, e.g. by
//                                      // editor.slot(name)), side: "right" to be beside Inspect
//                                      // when the panels are split (else left, with Layers), and
//                                      // open: (editor) => true to be the tab open at first.
//                                      // A stored arrangement without it puts it there too,
//                                      // or in the other pane when that side has none.
//                                      // render fills its element once, when the editor is
//                                      // built; editor is the
//                                      // editor (its doc, select, renderCanvas, and its element,
//                                      // which sends tess-edit:change). The canvas is told which
//                                      // one is open (panel) and drawn again when that changes;
//                                      // a panel that changes what it shows calls
//                                      // editor.renderCanvas(). label is translated (t)
//                                      // drop: { types, over, onDrop } takes what is dragged from the
//                                      // panel onto the canvas, by its dataTransfer types:
//                                      //   drop: { types: ["application/x-my-file+image"],
//                                      //     over: (types, { node, editor }) => ({ replace: node.id }) or ({ insert: "image" }) or null,
//                                      //     onDrop: (dataTransfer, { node, replace, parentId, index, at, editor }) =>
//                                      //       ({ values: { "attributes.src": url } }) or ({ insert: createNode("image", …) }) or null }
//                                      // over says while it's dragged (when only the types can be read)
//                                      // what letting go there would do: change the block it's over
//                                      // (replace, an id), or insert a block of a type where a Blocks
//                                      // tile would go, with the same indicator. onDrop reads the data
//                                      // and gives the change (or a promise of it): values set on the
//                                      // block it replaces, or the node to insert; one undo step either way
//     notes: { html: "…" },            // optional: what each output is, in the Code dialog
//     errors: "The note could not be rendered"  // shown before the reasons
//   })
//
// TessEdit has no kit of its own: a host (or a gem, such as Nuntius with its
// email) registers one with its root block and blocks, and brings TessEdit's
// blocks into it with extendBlock:
//
//   extendBlock("text", { kits: ["note"], render: { note: (node, ctx) => "<div>…</div>" } })
//
// which adds the kits and render hooks (and any fields, to its groups or in
// groups of their own, and defaults of the kit's) to the block as it is
// registered, also when another gem replaced it.

import { builtinBlocks, builtinCategories } from "tess_edit/blocks/builtin"
import { HIDDEN } from "tess_edit/blocks/fields"
import { t } from "tess_edit/core/i18n"
import { breakpointsOf } from "tess_edit/core/responsive"

const definitions = new Map()
const categoryList = new Map()
const kitList = new Map()
const sourceList = new Map()
const fieldTypeList = new Map()

// What the editor says when a kit's canvas can't be rendered, unless the kit says it itself (errors)
export const KIT_ERRORS = "The %{name} could not be rendered"

export function registerKit(kit) {
  const { key, name, root, canvas, outputs, breakpoints } = kit || {}
  if (!key || !name) throw new Error("A kit needs a key and a name")
  if (!root) throw new Error(`Kit ${key} needs a root block type`)
  if (typeof canvas !== "function" || typeof outputs !== "function") throw new Error(`Kit ${key} needs canvas(doc, options) and outputs(doc, options)`)
  if (breakpoints?.length && kit.devices) throw new Error(`Kit ${key} has breakpoints, which are its devices: give one`)
  kitList.set(key, { devices: null, notes: {}, errors: KIT_ERRORS, aliases: [], panels: [], startsAt: {}, ...kit, ...(breakpoints?.length ? { devices: breakpoints } : {}) })
  return kitList.get(key)
}

export function getKit(key) {
  return kitList.get(key)
}

export function kits() {
  return [...kitList.values()]
}

// The kit a document belongs to, from its root block
export function kitOf(doc) {
  return kits().find((kit) => kit.root === doc?.type || kit.aliases.includes(doc?.type))
}

function inKit(definition, kit) {
  return !kit || definition.kits.includes(kit)
}

// Tiles the host app gives at run time, such as reusable content from its
// server, in a section of their own at the bottom of the Blocks panel:
//
//   registerPaletteSource({
//     key: "snippets",
//     label: "Snippets",
//     items: async (editor) => [{ key, label, type, description, version }],
//                                      // null leaves the section out (e.g. not for this editor);
//                                      // `type` is the block type create gives, to show where it fits
//     create: async (item, editor) => node   // the node inserted, e.g. with renumber(block, { origin: true })
//   })
//
// A tile is dragged onto the canvas or clicked like any other. Its node goes
// where its type fits; a container that takes what its parent takes
// ("inherit") also needs its children to fit there.
export function registerPaletteSource(source) {
  const { key, label, items, create } = source || {}
  if (!key || !label) throw new Error("A palette source needs a key and a label")
  if (typeof items !== "function" || typeof create !== "function") throw new Error(`Palette source ${key} needs items(editor) and create(item, editor)`)
  sourceList.set(key, { ...source })
  return sourceList.get(key)
}

export function paletteSources() {
  return [...sourceList.values()]
}

export function registerCategory({ key, label, order = 100 }) {
  if (!key || !label) throw new Error("A category needs a key and a label")
  categoryList.set(key, { key, label, order })
}

export function registerBlock(definition) {
  const { type, name, render } = definition || {}
  if (!type || typeof type !== "string") throw new Error("A block needs a type")
  if (!name) throw new Error(`Block ${type} needs a name`)
  // A block of no kit yet (kits: []), such as a Table, gets its render hook
  // from the kit that takes it in (extendBlock)
  const ownKits = definition.kits ?? []
  if (ownKits.length && !Object.values(render || {}).some((hook) => typeof hook === "function")) throw new Error(`Block ${type} needs a render hook for its kits, e.g. render.${ownKits[0]}(node, ctx)`)
  if (!kits().some((kit) => kit.root === type) && !(definition.roles || []).length) throw new Error(`Block ${type} needs roles, e.g. ["content"]`)

  const palette = (definition.palette ?? (definition.category ? [{ key: type, label: name, icon: definition.icon, category: definition.category }] : [])).map((item) => ({
    icon: definition.icon,
    category: definition.category,
    create: ({ createNode }) => createNode(type),
    ...item,
    type
  }))
  const inline = definition.inline ?? (definition.richText ? [{ key: definition.richText }] : [])
  if (inline.some((part) => !part?.key)) throw new Error(`Block ${type} needs a key for each inline part`)
  definitions.set(type, { roles: [], kits: [], render: {}, ...definition, palette, inline })
  return definitions.get(type)
}

// The parts of a block edited on the canvas (see `inline`)
export function inlineParts(type) {
  return getBlock(type)?.inline || []
}

// The part with this key; a part whose key has a * stands for that part of
// each item of a list, e.g. "data.options.*.label" for "data.options.2.label"
export function inlinePart(type, key) {
  const part = inlineParts(type).find((candidate) => candidate.key === key || (candidate.key.includes("*") && keyPattern(candidate.key).test(key || "")))
  return part && { ...part, key }
}

function keyPattern(key) {
  return new RegExp(`^${key.split("*").map((piece) => piece.replace(/[.]/g, "\\.")).join("\\d+")}$`)
}

// The field types of ui/inspector.js
export const FIELD_TYPES = ["text", "textarea", "code", "size", "color", "select", "font", "segmented", "toggle", "spacing", "list", "image", "slot", "table"]

// A field type of the host's, for what TessEdit's own can't do, such as
// parts that depend on each other:
//
//   registerFieldType("rules", (node, field, value, set, editor) => element)
//
// It renders the control under the field's label in Inspect: value is the
// field's value (undefined when it has none), set(next) stores a new one as
// an undo step. Inspect doesn't render the field again after a set, so the
// element keeps its focus and updates itself; it renders all fields again
// when another block is selected or the document changes otherwise. A
// locked field's element is disabled through a fieldset around it.
// Registering a type again replaces it; TessEdit's own can't be.
export function registerFieldType(type, render) {
  if (!type || typeof type !== "string") throw new Error("A field type needs a name")
  if (FIELD_TYPES.includes(type)) throw new Error(`Field type ${type} is TessEdit's own`)
  if (typeof render !== "function") throw new Error(`Field type ${type} needs render(node, field, value, set, editor)`)
  fieldTypeList.set(type, render)
}

export function fieldType(type) {
  return fieldTypeList.get(type)
}

// Adds kits, roles, render hooks and field groups to a registered block. A
// group with the title of one it has adds its fields to that one; a new group
// goes last, or before the group its `before` names. Roles let it go where
// another kit's blocks take it. `defaults` gives it other defaults in a kit,
// from the block's own, which its tiles create it with there:
//
//   extendBlock("button", { defaults: { site: ({ attributes: { color, ...attributes }, data }) => ({ attributes, data }) } })
export function extendBlock(type, { kits = [], roles = [], render = {}, fields = [], defaults = {} } = {}) {
  const definition = definitions.get(type)
  if (!definition) throw new Error(`No block ${type} to extend`)
  definitions.set(type, {
    ...definition,
    kits: [...new Set([...definition.kits, ...kits])],
    roles: [...new Set([...definition.roles, ...roles])],
    render: { ...definition.render, ...render },
    fields: fields.reduce(addGroup, definition.fields || []),
    kitDefaults: { ...definition.kitDefaults, ...defaults }
  })
  return definitions.get(type)
}

function addGroup(groups, { before, ...group }) {
  if (groups.some((existing) => existing.title === group.title)) {
    return groups.map((existing) => (existing.title === group.title ? { ...existing, fields: [...existing.fields, ...group.fields] } : existing))
  }
  const index = groups.findIndex((existing) => existing.title === before)
  return index < 0 ? [...groups, group] : [...groups.slice(0, index), group, ...groups.slice(index)]
}

// The groups of fields Inspect shows for a block: its own, and in a kit with
// breakpoints Visibility, but for the kit's root and Content
export function fieldsFor(block, kit) {
  const groups = block?.fields || []
  if (!breakpointsOf(kit).length || !block || block.type === kit.root || block.type === "content") return groups
  return [...groups, { title: "Visibility", fields: [HIDDEN] }]
}

export function getBlock(type) {
  return definitions.get(type)
}

export function blockTypes() {
  return [...definitions.keys()]
}

export function isContainer(type) {
  return !!getBlock(type)?.accepts
}

// The block types that may go where the given roles are accepted, of a kit's
// blocks when one is given.
export function typesForRoles(roles, kit) {
  return [...definitions.values()].filter((definition) => inKit(definition, kit) && definition.roles.some((role) => roles.includes(role))).map((definition) => definition.type)
}

export function categories() {
  return [...categoryList.values()].sort((a, b) => a.order - b.order)
}

// Tiles for the Blocks panel, of a kit's blocks when one is given: in the
// order of the kit's `palette`, the others after them in registration order.
export function paletteItems(kit) {
  const items = [...definitions.values()].filter((definition) => inKit(definition, kit)).flatMap((definition) => definition.palette)
  const order = kitList.get(kit)?.palette || []
  const rank = (item) => (order.includes(item.key) ? order.indexOf(item.key) : order.length)
  return items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(({ item }) => item)
}

export function paletteItem(key) {
  return paletteItems().find((item) => item.key === key)
}

export function label(node) {
  const definition = getBlock(node.type)
  return definition?.label?.(node) || t(definition?.name) || node.type
}

builtinCategories.forEach(registerCategory)
builtinBlocks.forEach(registerBlock)
