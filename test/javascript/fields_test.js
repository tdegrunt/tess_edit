import { test } from "node:test"
import assert from "node:assert/strict"
import { FONTS, HIDDEN, fontOptions, typography } from "tess_edit/blocks/fields"

test("a font field offers the host's fonts, or common ones, after the placeholder", () => {
  assert.equal(typography().fields[0].type, "font")
  assert.deepEqual(fontOptions(undefined, "", "Inherit"), [{ value: "", label: "Inherit" }, ...FONTS])
  assert.deepEqual(fontOptions(["Maytra", "'EB Garamond', serif", { value: "Helvetica, Arial, sans-serif", label: "Helvetica" }], ""), [
    { value: "", label: "Default" },
    { value: "Maytra", label: "Maytra" },
    { value: "'EB Garamond', serif", label: "EB Garamond" },
    { value: "Helvetica, Arial, sans-serif", label: "Helvetica" }
  ])
})

test("a font that isn't offered stays, as it is", () => {
  const options = fontOptions(["Maytra"], "Comic Sans MS")
  assert.deepEqual(options.at(-1), { value: "Comic Sans MS", label: "Comic Sans MS" })
  assert.equal(fontOptions(["Maytra"], "Maytra").length, 2)
})

test("the built-in layout fields are responsive, content fields aren't", async () => {
  const { getBlock } = await import("tess_edit/core/registry")
  const field = (type, key) => getBlock(type).fields.flatMap((group) => group.fields).find((candidate) => candidate.key === key)
  for (const [type, key] of [["section", "attributes.padding"], ["section", "attributes.direction"], ["section", "attributes.text-align"], ["column", "attributes.width"], ["column", "attributes.vertical-align"], ["column", "attributes.padding"], ["text", "attributes.align"], ["text", "attributes.font-size"], ["text", "attributes.line-height"], ["spacer", "attributes.height"], ["image", "attributes.width"], ["button", "attributes.width"]]) {
    assert.equal(field(type, key)?.responsive, true, `${type} ${key}`)
  }
  assert.notEqual(field("text", "data.content")?.responsive, true)
  assert.notEqual(field("button", "attributes.href")?.responsive, true)
  assert.equal(HIDDEN.responsive, true)
})
