require "application_system_test_case"

# The demo's Site kit gives the editor colors (data-tess-edit-options-value),
# which colour fields offer as swatches.
class SwatchesTest < ApplicationSystemTestCase
  setup do
    visit "/?kit=site"
    within_canvas("Site") { canvas_block("Welcome to the club").click }
    2.times { find(".tess-edit button[title='Select parent']").click }
    within("[data-tess-edit-panel='inspect']") { assert_selector "h2", text: "Section" }
  end

  def background
    find("[data-tess-edit-panel='inspect'] span", text: "Background", exact_text: true).find(:xpath, "..")
  end

  test "a colour field offers the host's colours, and picks one as its value" do
    swatch = background.find("button[title='Primary']")
    assert_equal "false", swatch["aria-pressed"]
    swatch.click

    eventually { assert_equal "var(--site-primary)", blocks_of(document_json).find { |n| n["type"] == "section" }.dig("attributes", "background-color") }
    assert_equal "true", background.find("button[title='Primary']")["aria-pressed"]
    assert_equal "var(--site-primary)", background.find("input[type='text']").value
  end

  private

  def blocks_of(node) = [node] + Array(node["children"]).flat_map { |child| blocks_of(child) }
end
