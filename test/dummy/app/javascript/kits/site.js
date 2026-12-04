// A kit with breakpoints and blocks, as a host has for a website (?kit=site):
// Desktop, Tablet and Phone, TessEdit's Section, Column, Text and Button
// taken in with extendBlock, and a canvas that renders the device it's told,
// each responsive value at it and a hidden block faded. The tests use it
// (test/system/breakpoints_test.rb).

import { extendBlock, registerBlock, registerKit } from "tess_edit/core/registry"
import { createDocument, createNode } from "tess_edit/core/document"
import { escapeAttribute, escapeText, richTextToHtml } from "tess_edit/export/richtext"
import { valueAt } from "tess_edit/core/responsive"

const breakpoints = [
  { key: "desktop", icon: "desktop", title: "Desktop" },
  { key: "tablet", icon: "tablet", title: "Tablet", width: "768px", max: 1023 },
  { key: "phone", icon: "mobile", title: "Phone", width: "375px", max: 767 }
]

// An inline style of the declarations that have a value
const css = (declarations) => {
  const text = Object.entries(declarations)
    .filter(([, value]) => value)
    .map(([property, value]) => `${property}:${value}`)
    .join(";")
  return text ? ` style="${escapeAttribute(text)}"` : ""
}

function toSiteHtml(doc, device) {
  const at = (node, key) => valueAt(node, `attributes.${key}`, device, kit)
  const open = (node, declarations) => `<div class="tess-${node.id}"${css({ ...declarations, opacity: at(node, "hidden") === true ? "0.4" : null })}>`
  const children = (node) => node.children.map(render).join("\n")
  const blocks = {
    site: (node) => `<!doctype html><html><body class="tess-${node.id}" data-device="${escapeAttribute(device || "")}" style="margin:0;font-family:system-ui,sans-serif">${children(node)}</body></html>`,
    section: (node) => `${open(node, { display: "flex", gap: "12px", "flex-direction": at(node, "direction") === "rtl" ? "row-reverse" : null, padding: at(node, "padding"), "text-align": at(node, "text-align") })}${children(node)}</div>`,
    column: (node) => `${open(node, { flex: at(node, "width") ? `0 0 ${at(node, "width")}` : "1", "min-width": "0" })}${children(node)}</div>`,
    text: (node) => `${open(node, { "font-size": at(node, "font-size") })}${richTextToHtml(node.data.content)}</div>`,
    button: (node) => `${open(node, { "text-align": at(node, "align") })}<a href="${escapeAttribute(node.attributes.href || "#")}">${escapeText(node.data.content)}</a></div>`
  }
  const render = (node) => (blocks[node.type] || children)(node)
  return render(doc)
}

const rich = (value) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: value }] }] })

function starter() {
  const doc = createDocument("site")
  doc.children = [
    createNode("section", {
      attributes: { padding: "40px 0px" },
      children: [
        createNode("column", { attributes: { width: "50%" }, children: [createNode("text", { data: { content: rich("Welcome to the club") } })] }),
        createNode("column", { attributes: { width: "50%" }, children: [createNode("button", { attributes: { href: "/join" }, data: { content: "Join us" } })] })
      ]
    })
  ]
  return doc
}

const kit = registerKit({
  key: "site",
  name: "Site",
  root: "site",
  breakpoints,
  // On a phone the columns stack, in their own order, unless set there
  startsAt: { "attributes.columns": { phone: "1" }, "attributes.direction": { phone: "ltr" } },
  starter,
  canvas: async (doc, { device }) => ({ html: toSiteHtml(doc, device), errors: [] }),
  // Not told the device's: what's stored is the same at every device
  outputs: async (doc) => ({ outputs: { html: toSiteHtml(doc, null) }, errors: [] }),
  errors: "The site could not be rendered"
})

registerBlock({
  type: "site",
  name: "Page",
  icon: "root",
  kits: ["site"],
  accepts: ["body"],
  fields: [],
  render: { site: () => "" }
})

for (const type of ["section", "column", "text", "button"]) {
  extendBlock(type, { kits: ["site"], render: { site: () => "" } })
}

// Columns per row, a value per breakpoint, which startsAt makes 1 on a phone
extendBlock("section", {
  fields: [
    {
      title: "Section",
      fields: [{ key: "attributes.columns", label: "Columns per row", type: "select", options: [{ value: "", label: "As the columns" }, "1", "2"], responsive: true, visible: (node, editor) => editor.kit?.key === "site" }]
    }
  ]
})
