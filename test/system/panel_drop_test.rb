require "application_system_test_case"

# A kit's panel whose rows are dragged onto the canvas: the demo Note's Files
# panel (?files=1, test/dummy/app/javascript/kits/note.js) and its drop hook.
# An image onto an Image block replaces its image; elsewhere it makes an
# Image block, a document a Button, where it's let go, each one undo step.
class PanelDropTest < ApplicationSystemTestCase
  setup do
    visit "/?files=1"
    within_canvas { assert_text "Thanks for your order" }
    within(".tess-edit") { click_on "Files" }
    assert_selector "[data-demo-file='Logo']"
  end

  def blocks_of(node) = [node] + Array(node["children"]).flat_map { |child| blocks_of(child) }

  def nodes(type) = blocks_of(document_json).select { |node| node["type"] == type }

  test "an image onto an Image block replaces its image, as one undo step" do
    images = nodes("image").size
    assert drag_file("Logo", "img[src*='Welcome']"), "the canvas takes it"

    within_canvas { assert_selector "img[src*='text=Logo']" }
    eventually { assert_match(/text=Logo/, nodes("image").first.dig("attributes", "src")) }
    assert_equal "Logo", nodes("image").first.dig("attributes", "alt")
    assert_equal images, nodes("image").size

    find(".tess-edit button[title='Undo (⌘Z)']").click
    eventually { assert_match(/text=Welcome/, nodes("image").first.dig("attributes", "src")) }
  end

  test "an image elsewhere is a new Image block where it's let go" do
    images = nodes("image").size
    assert drag_file("Logo", "strong", text: "Welcome!")

    eventually { assert_equal images + 1, nodes("image").size }
    image = nodes("image").find { |node| node.dig("attributes", "src").to_s.include?("text=Logo") }
    assert image
    assert_selector ".tess-edit h2", text: "Image"

    find(".tess-edit button[title='Undo (⌘Z)']").click
    eventually { assert_equal images, nodes("image").size }
  end

  test "a document is a Button linking it" do
    assert drag_file("Price list.pdf", "strong", text: "Welcome!")

    eventually do
      button = nodes("button").find { |node| node.dig("attributes", "href") == "/files/price-list.pdf" }
      assert button
      assert_equal "Price list.pdf", button.dig("data", "content")
    end
  end

  test "while dragged, the canvas shows where it goes" do
    # Again, should the canvas be drawn again meanwhile, which takes the indicator away
    eventually do
      drag_file("Logo", "img[src*='Welcome']", drop: false)
      within_canvas { assert_selector ".tess-indicator.tess-fill", wait: 0 }
    end
  end

  test "what no panel's drop hook takes isn't taken" do
    taken = execute_script(<<~JS)
      const frame = document.querySelector("iframe[title='Note canvas']")
      const target = frame.contentDocument.querySelector("img[src*='Welcome']")
      const dataTransfer = new DataTransfer()
      dataTransfer.setData("application/x-something-else", "{}")
      const rect = target.getBoundingClientRect()
      return !target.dispatchEvent(new frame.contentWindow.DragEvent("dragover", { clientX: rect.left + 5, clientY: rect.top + 5, bubbles: true, cancelable: true, dataTransfer }))
    JS
    assert_not taken
  end

  private

  # Drags a row of the Files panel onto an element in the canvas, as the
  # browser would: dragstart on the row, dragover and drop on the element.
  # True when the canvas took it (prevented the dragover's default).
  def drag_file(name, selector, text: nil, drop: true)
    execute_script(<<~JS, name, selector, text, drop)
      const [name, selector, text, drop] = arguments
      const row = document.querySelector(`[data-demo-file='${name}']`)
      const frame = document.querySelector("iframe[title='Note canvas']")
      const doc = frame.contentDocument
      const target = [...doc.querySelectorAll(selector)].find((element) => !text || element.textContent.trim() === text)
      const rect = target.getBoundingClientRect()
      const at = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }
      const dataTransfer = new DataTransfer()
      row.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer }))
      const over = doc.elementFromPoint(at.clientX, at.clientY)
      const taken = !over.dispatchEvent(new frame.contentWindow.DragEvent("dragover", { ...at, dataTransfer }))
      if (drop) over.dispatchEvent(new frame.contentWindow.DragEvent("drop", { ...at, dataTransfer }))
      row.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer }))
      return taken
    JS
  end
end
