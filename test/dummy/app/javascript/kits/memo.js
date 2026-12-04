// A kit of its root alone, as a host app has for a text message: no Blocks
// or Layers panels, a field whose hint counts what's typed, and a canvas
// that previews it with the editor's options (?kit=memo). It has
// breakpoints, its padding a value per breakpoint, and its canvas renders
// the device it's told. The tests use it (test/system/kit_without_blocks_test.rb,
// test/system/breakpoints_test.rb).

import { registerBlock, registerKit } from "tess_edit/core/registry"
import { createDocument } from "tess_edit/core/document"
import { escapeAttribute, escapeText } from "tess_edit/export/richtext"
import { padding } from "tess_edit/blocks/fields"
import { valueAt } from "tess_edit/core/responsive"

const breakpoints = [
  { key: "desktop", icon: "desktop", title: "Desktop" },
  { key: "tablet", icon: "tablet", title: "Tablet", width: "768px", max: 1023 },
  { key: "phone", icon: "mobile", title: "Phone", width: "375px", max: 767 }
]

const preview = (doc, options = {}, device = null) =>
  `<!doctype html><html><body class="tess-${doc.id}" data-device="${escapeAttribute(device || "")}" style="margin:0;padding:${escapeAttribute(valueAt(doc, "attributes.padding", device, kit) || "0px")};font-family:system-ui,sans-serif;background:#f3f4f6"><p style="max-width:280px;padding:10px 14px;border-radius:16px;background:#fff">${escapeText(options.from || "Memo")}: ${escapeText(doc.data.text)}</p><a data-tess-open href="/?kit=note">Open a note</a></body></html>`

const kit = registerKit({
  key: "memo",
  name: "Memo",
  root: "memo",
  blocks: false,
  breakpoints,
  starter: () => {
    const doc = createDocument("memo")
    doc.data.text = "Back at {{ time }}"
    doc.attributes.padding = "32px"
    return doc
  },
  canvas: async (doc, { options, device }) => ({ html: preview(doc, options, device), errors: [] }),
  outputs: async (doc) => ({ outputs: {}, errors: [] }),
  errors: "The memo could not be shown"
})

registerBlock({
  type: "memo",
  name: "Memo",
  icon: "root",
  kits: ["memo"],
  defaults: () => ({ data: { text: "" } }),
  fields: [{ title: "Memo", fields: [{ key: "data.text", label: "Text", type: "textarea", liquid: true, hint: (value) => `${value.length} / 160` }, padding] }],
  render: { memo: () => "" }
})
