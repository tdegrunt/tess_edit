// Images to choose from, kept by the host app. The editor's mediaUrl answers:
//
//   GET                                → { images: [{ id, url, name, folder }] }
//   POST multipart/form-data, "file"   → { id, url, name, folder }, or { errors: [...] }
//
// `id` is the host's own reference to the image, `url` is where the document
// loads it from, `folder` (optional) the folder it's in, such as
// "Logos/Clubs", which the picker groups the images by. An image field (type "image") stores both: the URL in its
// key, the id and where the image comes from in its `image` and `source` keys.

import { getValue } from "tess_edit/core/document"
import { t } from "tess_edit/core/i18n"

function csrfHeaders() {
  const token = document.querySelector("meta[name='csrf-token']")?.content
  return token ? { "X-CSRF-Token": token } : {}
}

async function json(response, action) {
  const result = (response.headers.get("Content-Type") || "").includes("json") ? await response.json() : null
  if (!response.ok || !result) throw new Error(result?.errors?.join(", ") || t("%{action} failed (%{status})", { action, status: `${response.status} ${response.statusText}` }))
  return result
}

export async function fetchMedia(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, credentials: "same-origin" })
  return (await json(response, t("Loading the images"))).images || []
}

export async function uploadMedia(url, file) {
  const body = new FormData()
  body.append("file", file)
  const response = await fetch(url, { method: "POST", headers: { Accept: "application/json", ...csrfHeaders() }, body, credentials: "same-origin" })
  return json(response, t("The upload"))
}

// The images by folder, for the picker: those without one first, as they
// came, then each folder's, by the folder's name:
//   [{ folder: null, images }, { folder: "Logos", images }, …]
export function imagesByFolder(images) {
  const groups = new Map()
  for (const image of images) {
    const folder = image.folder || null
    if (!groups.has(folder)) groups.set(folder, [])
    groups.get(folder).push(image)
  }
  const named = [...groups.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b))
  return [...(groups.has(null) ? [null] : []), ...named].map((folder) => ({ folder, images: groups.get(folder) }))
}

// The Image block's image field
export const IMAGE_FIELD = { key: "attributes.src", image: "data.image", source: "data.source" }

// An image field for an image attribute, e.g. a background:
//   imageField("attributes.background-url", "Background image", "data.background")
export function imageField(key, label, image) {
  return { key, label, type: "image", image, source: `${image}Source`, liquid: true }
}

// The image fields of a block definition
export function imageFields(definition) {
  return (definition?.fields || []).flatMap((group) => group.fields || []).filter((field) => field.type === "image")
}

// Where a field's image comes from: "upload" (one of the host's images) or
// "web" (any URL). Without a mediaUrl there are only web images.
export function imageSource(node, editor, field = IMAGE_FIELD) {
  if (!editor?.media?.enabled) return "web"
  return getValue(node, field.source) || (getValue(node, field.image) ? "upload" : "web")
}
