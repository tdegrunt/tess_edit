// Entry point. In the host app:
//
//   import { application } from "controllers/application"
//   import { registerTessEdit } from "tess_edit"
//   registerTessEdit(application)

import EditorController from "tess_edit/controllers/editor_controller"

export { EditorController }
export { COMPILE_URL, compile } from "tess_edit/export/compile"
export { escapeAttribute, escapeText, richTextToHtml } from "tess_edit/export/richtext"
export { tableHtml } from "tess_edit/export/table"
export { contentNode, createDocument, createNode, find, findType, getValue, normalize, renumber, withContent } from "tess_edit/core/document"
export { baseBreakpoint, breakpointsOf, hasOverride, inheritedAt, resetAt, setValueAt, valueAt } from "tess_edit/core/responsive"
export { CONTENT_END, CONTENT_START } from "tess_edit/blocks/content"
export { registerBlock, registerCategory, registerFieldType, registerKit, registerPaletteSource, extendBlock, fieldsFor, getBlock, getKit, kitOf, kits, blockTypes, paletteItems, paletteSources } from "tess_edit/core/registry"
export * as fields from "tess_edit/blocks/fields"
export { imageField } from "tess_edit/core/media"
export { cellOf, tableOf } from "tess_edit/core/table"

export function registerTessEdit(application, identifier = "tess-edit") {
  application.register(identifier, EditorController)
}
