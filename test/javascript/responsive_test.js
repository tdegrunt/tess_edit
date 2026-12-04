import { test } from "node:test"
import assert from "node:assert/strict"
import { createNode, find, getValue, insert, normalize } from "tess_edit/core/document"
import { baseBreakpoint, breakpointsOf, hasOverride, inheritedAt, resetAt, setValueAt, valueAt } from "tess_edit/core/responsive"
import { getKit, registerBlock, registerKit } from "tess_edit/core/registry"
import "./page_kit.js"

const renderNothing = () => ""

registerKit({
  key: "site",
  name: "Site",
  root: "site",
  breakpoints: [
    { key: "desktop", icon: "monitor", title: "Desktop" },
    { key: "tablet", icon: "tablet", title: "Tablet", width: "768px", max: 1023 },
    { key: "phone", icon: "phone", title: "Phone", width: "375px", max: 767 }
  ],
  canvas: async () => ({ html: "", errors: [] }),
  outputs: async () => ({ outputs: {}, errors: [] })
})
registerBlock({ type: "site", name: "Site", kits: ["site"], accepts: ["body"], render: { site: renderNothing } })
registerBlock({ type: "panel", name: "Panel", roles: ["body"], kits: ["site"], render: { site: renderNothing } })

const kit = getKit("site")

function sample(node = {}) {
  const doc = normalize({ type: "site", id: "root", attributes: {}, data: {}, children: [] })
  const panel = insert(doc, doc.id, 0, { ...createNode("panel"), ...node })
  return { doc, panel }
}

test("a kit's breakpoints, widest first, the first being the base", () => {
  assert.deepEqual(breakpointsOf(kit).map((breakpoint) => breakpoint.key), ["desktop", "tablet", "phone"])
  assert.equal(baseBreakpoint(kit), "desktop")
  assert.deepEqual(breakpointsOf(getKit("page")), [])
  assert.equal(baseBreakpoint(getKit("page")), null)
})

test("a breakpoint without its own value takes the next wider one's", () => {
  const node = { attributes: { padding: "80px" }, responsive: { tablet: { "attributes.padding": "40px" } } }
  assert.equal(valueAt(node, "attributes.padding", "phone", kit), "40px")
  assert.equal(valueAt(node, "attributes.padding", "tablet", kit), "40px")
  assert.equal(valueAt(node, "attributes.padding", "desktop", kit), "80px")
  assert.equal(inheritedAt(node, "attributes.padding", "tablet", kit), "80px")
  assert.equal(inheritedAt(node, "attributes.padding", "phone", kit), "40px")
})

test("false and an empty string are values, not gaps", () => {
  const node = {
    attributes: { hidden: true, padding: "80px" },
    responsive: { phone: { "attributes.hidden": false, "attributes.padding": "" } }
  }
  assert.equal(valueAt(node, "attributes.hidden", "phone", kit), false)
  assert.equal(hasOverride(node, "attributes.hidden", "phone"), true)
  assert.equal(valueAt(node, "attributes.padding", "phone", kit), "")
  assert.equal(hasOverride(node, "attributes.padding", "phone"), true)
  assert.equal(hasOverride(node, "attributes.hidden", "tablet"), false)
  assert.equal(valueAt(node, "attributes.hidden", "tablet", kit), true)
})

test("setting at the base writes the field, elsewhere an override", () => {
  const { doc, panel } = sample({ attributes: { padding: "80px" } })
  setValueAt(doc, panel.id, "attributes.padding", "desktop", "10px", kit)
  assert.equal(find(doc, panel.id).node.attributes.padding, "10px")
  assert.equal(find(doc, panel.id).node.responsive, undefined)
  setValueAt(doc, panel.id, "attributes.padding", "phone", "5px", kit)
  const node = find(doc, panel.id).node
  assert.equal(node.attributes.padding, "10px")
  assert.equal(node.responsive.phone["attributes.padding"], "5px")
  setValueAt(doc, panel.id, "attributes.padding", "phone", "", kit)
  assert.equal(find(doc, panel.id).node.responsive.phone["attributes.padding"], "")
})

test("a null breakpoint is the base", () => {
  const { doc, panel } = sample()
  setValueAt(doc, panel.id, "attributes.padding", null, "3px", kit)
  assert.equal(getValue(find(doc, panel.id).node, "attributes.padding"), "3px")
  assert.equal(find(doc, panel.id).node.responsive, undefined)
})

test("reset removes the key, then the empty breakpoint and responsive", () => {
  const { doc, panel } = sample()
  setValueAt(doc, panel.id, "attributes.padding", "phone", "5px", kit)
  setValueAt(doc, panel.id, "attributes.margin", "phone", "1px", kit)
  resetAt(doc, panel.id, "attributes.padding", "phone")
  assert.deepEqual(find(doc, panel.id).node.responsive, { phone: { "attributes.margin": "1px" } })
  resetAt(doc, panel.id, "attributes.margin", "phone")
  assert.equal(find(doc, panel.id).node.responsive, undefined)
})

test("normalize drops breakpoints the kit doesn't have and the base's", () => {
  const input = { type: "site", id: "root", children: [{ type: "panel", id: "p", responsive: { watch: { "attributes.padding": "1px" }, desktop: { "attributes.padding": "2px" }, phone: { "attributes.padding": "1px" } } }] }
  assert.deepEqual(normalize(input).children[0].responsive, { phone: { "attributes.padding": "1px" } })
  const junk = { type: "site", id: "root", children: [{ type: "panel", id: "p", responsive: "x" }, { type: "panel", id: "q", responsive: { phone: "x", tablet: {} } }] }
  const [one, two] = normalize(junk).children
  assert.equal("responsive" in one, false)
  assert.equal("responsive" in two, false)
})

test("a kit without breakpoints: valueAt is getValue", () => {
  const page = getKit("page")
  const node = { attributes: { padding: "80px" }, responsive: { phone: { "attributes.padding": "1px" } } }
  assert.equal(valueAt(node, "attributes.padding", "phone", page), "80px")
  const doc = normalize({ type: "page", id: "root", children: [{ type: "section", id: "s", responsive: { phone: { "attributes.padding": "1px" } } }] })
  assert.equal("responsive" in doc.children[0], false)
  const section = insert(doc, doc.id, 0, createNode("section"))
  setValueAt(doc, section.id, "attributes.padding", "phone", "9px", page)
  assert.equal(find(doc, section.id).node.responsive, undefined)
  assert.equal(find(doc, section.id).node.attributes.padding, "9px")
})

test("hasOverride looks at the node's own keys, not the prototype's", () => {
  assert.equal(hasOverride({ responsive: { phone: {} } }, "toString", "phone"), false)
  assert.equal(hasOverride({ responsive: { phone: {} } }, "constructor", "phone"), false)
})

test("a breakpoint the kit doesn't declare writes nothing", () => {
  const { doc, panel } = sample({ attributes: { padding: "5px" } })
  const before = JSON.stringify(doc)
  setValueAt(doc, panel.id, "attributes.padding", "fone", "9px", kit)
  assert.equal(JSON.stringify(doc), before)
})

const stacking = registerKit({
  key: "stacking",
  name: "Stacking",
  root: "stacking",
  breakpoints: kit.breakpoints,
  startsAt: { "attributes.columns": { tablet: "2" }, "attributes.direction": { phone: "ltr" } },
  canvas: async () => ({ html: "", errors: [] }),
  outputs: async () => ({ outputs: {}, errors: [] })
})

test("registerKit keeps startsAt, and a kit without it has none", () => {
  assert.deepEqual(stacking.startsAt["attributes.direction"], { phone: "ltr" })
  assert.deepEqual(kit.startsAt, {})
})

test("where a field starts again it takes the kit's value, not the wider breakpoint's", () => {
  const node = { attributes: { columns: "4", direction: "rtl" } }
  assert.equal(valueAt(node, "attributes.columns", "desktop", stacking), "4")
  assert.equal(valueAt(node, "attributes.columns", "tablet", stacking), "2")
  // Narrower breakpoints take it from there
  assert.equal(valueAt(node, "attributes.columns", "phone", stacking), "2")
  assert.equal(inheritedAt(node, "attributes.columns", "phone", stacking), "2")
  assert.equal(inheritedAt(node, "attributes.columns", "tablet", stacking), "2")
  assert.equal(valueAt(node, "attributes.direction", "tablet", stacking), "rtl")
  assert.equal(valueAt(node, "attributes.direction", "phone", stacking), "ltr")
  assert.equal(inheritedAt(node, "attributes.direction", "phone", stacking), "ltr")
  // Another kit, the same node: the plain cascade
  assert.equal(valueAt(node, "attributes.direction", "phone", kit), "rtl")
})

test("a value of its own where a field starts again wins, and narrower ones take it", () => {
  const node = { attributes: { columns: "4", direction: "rtl" }, responsive: { tablet: { "attributes.columns": "3" }, phone: { "attributes.direction": "rtl" } } }
  assert.equal(valueAt(node, "attributes.columns", "tablet", stacking), "3")
  assert.equal(valueAt(node, "attributes.columns", "phone", stacking), "3")
  assert.equal(inheritedAt(node, "attributes.columns", "tablet", stacking), "2")
  assert.equal(inheritedAt(node, "attributes.columns", "phone", stacking), "3")
  assert.equal(valueAt(node, "attributes.direction", "phone", stacking), "rtl")
  assert.equal(inheritedAt(node, "attributes.direction", "phone", stacking), "ltr")
})
