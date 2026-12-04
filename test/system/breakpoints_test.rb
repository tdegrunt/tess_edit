require "application_system_test_case"

# A kit with breakpoints: the demo's Memo (test/dummy/app/javascript/kits/memo.js),
# Desktop, Tablet and Phone, its root's Padding a value per breakpoint.
class BreakpointsTest < ApplicationSystemTestCase
  UNDO = [(RUBY_PLATFORM.include?("darwin") ? :command : :control), "z"]

  setup do
    visit "/?kit=memo"
    within_canvas("Memo") { assert_text "Ada: Back at {{ time }}" }
  end

  test "the device is the kit's breakpoint, and the canvas is told it" do
    within_canvas("Memo") { assert_selector "body[data-device='desktop']" }
    find("button[title='Phone']").click
    within_canvas("Memo") { assert_selector "body[data-device='phone']" }
    find("button[title='Tablet']").click
    within_canvas("Memo") { assert_selector "body[data-device='tablet']" }
  end

  test "at Phone a notice says changes apply to it and narrower" do
    assert_no_text "Layout changes apply to"
    find("button[title='Phone']").click
    assert_text "Layout changes apply to Phone and narrower"
    find("button[title='Desktop']").click
    assert_no_text "Layout changes apply to"
  end

  test "a change on Phone is the phone's; Desktop keeps its value; undo takes it back" do
    find("button[title='Phone']").click
    within("[data-tess-edit-panel='inspect']") do
      find("input[title='Top']").set("4px")
      find("input[title='Right']").set("0px")
      find("input[title='Bottom']").set("4px")
      find("input[title='Left']").set("0px")
    end

    eventually do
      assert_equal({"phone" => {"attributes.padding" => "4px 0px"}}, document_json["responsive"])
      assert_equal "32px", document_json.dig("attributes", "padding")
    end
    within_canvas("Memo") { assert_selector "body[style*='padding:4px 0px']" }

    find("button[title='Desktop']").click
    within_canvas("Memo") { assert_selector "body[style*='padding:32px']" }

    find(".tess-edit").send_keys(UNDO)
    eventually { assert_nil document_json["responsive"] }
    assert_equal "32px", document_json.dig("attributes", "padding")
  end
end

# A kit with breakpoints and blocks: the demo's Site
# (test/dummy/app/javascript/kits/site.js), a section with two columns, a
# text and a button. Inspect shows a responsive field's value at the device
# the canvas shows, with a dot and a reset when it's that device's own.
class BreakpointsInspectTest < ApplicationSystemTestCase
  setup do
    visit "/?kit=site"
    within_canvas("Site") { assert_text "Welcome to the club" }
  end

  test "at Phone a field shows what it inherits, and once set, a dot and a reset" do
    select_section
    find("button[title='Phone']").click

    within("[data-tess-edit-panel='inspect']") do
      padding = find("[data-tess-responsive]:has(input[title='Top'])")
      assert_equal "inherited", padding["data-tess-responsive"]
      assert_equal "40px", padding.find("input[title='Top']").value
      assert_equal "0px", padding.find("input[title='Right']").value
      assert_no_selector "button[title^='Back to']"

      padding.find("input[title='Top']").set("8px")
      assert_selector "[data-tess-responsive='own']:has(input[title='Top'])"
      assert_selector "[data-tess-responsive='own'] [title='Set for Phone']"
      assert_selector "button[title='Back to 40px 0px']"
    end
    eventually { assert_equal({"phone" => {"attributes.padding" => "8px 0px 40px 0px"}}, section["responsive"]) }
    assert_equal "40px 0px", section.dig("attributes", "padding")

    within("[data-tess-edit-panel='inspect']") do
      find("button[title='Back to 40px 0px']").click
      assert_selector "[data-tess-responsive='inherited']:has(input[title='Top'])"
      assert_equal "40px", find("input[title='Top']").value
      assert_no_selector "[title='Set for Phone']"
    end
    eventually { assert_nil section["responsive"] }
  end

  test "Hidden off on Phone shows a block hidden on Desktop" do
    select_section
    within("[data-tess-edit-panel='inspect']") { check "Hidden" }
    eventually { assert_equal true, section.dig("attributes", "hidden") }
    within_canvas("Site") { assert_selector "[style*='opacity:0.4']" }

    find("button[title='Phone']").click
    within("[data-tess-edit-panel='inspect']") do
      assert_checked_field "Hidden"
      uncheck "Hidden"
      assert_selector "[data-tess-responsive='own'] [title='Set for Phone']"
    end
    eventually { assert_equal({"phone" => {"attributes.hidden" => false}}, section["responsive"]) }
    assert_equal true, section.dig("attributes", "hidden")
    within_canvas("Site") { assert_no_selector "[style*='opacity:0.4']" }
  end

  test "the reset says what the field inherits as it shows it" do
    select_section
    within("[data-tess-edit-panel='inspect']") { field("Align").click_button("Right") }
    eventually { assert_equal "right", section.dig("attributes", "text-align") }

    find("button[title='Phone']").click
    within("[data-tess-edit-panel='inspect']") do
      field("Align").click_button("Center")
      assert_selector "button[title='Back to Right']"
      check "Hidden"
      assert_selector "button[title='Back to Off']"
    end
    eventually { assert_equal({"phone" => {"attributes.text-align" => "center", "attributes.hidden" => true}}, section["responsive"]) }
  end

  test "where the kit says a field starts again, Phone shows its value there, and a choice is the phone's" do
    select_section
    within("[data-tess-edit-panel='inspect']") do
      field("Column order").click_button("Right to left")
      field("Columns per row").find("select").select("2")
    end
    eventually { assert_equal({"direction" => "rtl", "columns" => "2"}, section["attributes"].slice("direction", "columns")) }

    find("button[title='Phone']").click
    within("[data-tess-edit-panel='inspect']") do
      columns = field("Columns per row")
      assert_equal "inherited", columns["data-tess-responsive"]
      assert_equal "1", columns.find("select").value
      columns.find("select").select("2")
      assert_equal "own", field("Columns per row")["data-tess-responsive"]
      assert_selector "button[title='Back to 1'][aria-label='Back to 1']"

      order = field("Column order")
      assert_equal "inherited", order["data-tess-responsive"]
      order.assert_selector "button.bg-blue-600", text: "Left to right"
      order.click_button("Right to left")
      assert_selector "button[title='Back to Left to right']"
    end
    eventually { assert_equal({"phone" => {"attributes.columns" => "2", "attributes.direction" => "rtl"}}, section["responsive"]) }
  end

  # Its value is the block's own at every device: editing it on Phone changes Desktop's
  test "fields that aren't responsive are the same at every device" do
    within_canvas("Site") { canvas_block("Join us").click }
    find("button[title='Phone']").click

    within("[data-tess-edit-panel='inspect']") do
      link = find("span", text: "Link", exact_text: true).find(:xpath, "..")
      assert_nil link["data-tess-responsive"]
      assert_selector "[data-tess-responsive]:has(input[placeholder='Auto'])"
      link.find("input").set("/members")
    end

    eventually { assert_equal "/members", button.dig("attributes", "href") }
    assert_nil button["responsive"]
  end

  private

  def select_section
    within_canvas("Site") { canvas_block("Welcome to the club").click }
    2.times { find(".tess-edit button[title='Select parent']").click }
    within("[data-tess-edit-panel='inspect']") { assert_selector "h2", text: "Section" }
  end

  # A field in Inspect by its label
  def field(label) = find("span", text: label, exact_text: true).find(:xpath, "..")

  def section = block_of_type("section")

  def button = block_of_type("button")

  def block_of_type(type, node = document_json)
    return node if node["type"] == type
    Array(node["children"]).lazy.filter_map { |child| block_of_type(type, child) }.first
  end
end
