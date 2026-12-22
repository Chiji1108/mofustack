import XCTest

final class EditorUITests: XCTestCase {
    @MainActor
    func testEditValidateDiscardAndSave() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let seats = app.textFields["capacity"]
        XCTAssertTrue(seats.waitForExistence(timeout: 12))
        XCTAssertFalse(app.buttons["save"].isEnabled)
        capture("ready")

        seats.tap()
        seats.typeText("99")
        let error = app.staticTexts["capacity-error"]
        XCTAssertTrue(error.waitForExistence(timeout: 4))
        XCTAssertTrue(error.label.contains("200"))
        app.buttons["save"].tap()
        XCTAssertFalse(app.staticTexts["saved"].exists)
        app.buttons["discard"].tap()
        XCTAssertEqual(seats.value as? String, "12")
        XCTAssertFalse(error.exists)

        app.buttons["language"].tap()
        seats.tap()
        seats.typeText("99")
        XCTAssertTrue(error.waitForExistence(timeout: 4))
        XCTAssertTrue(error.label.contains("以下"))
        XCTAssertTrue(error.isHittable)
        capture("errors")
        seats.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 4) + "32")
        XCTAssertFalse(error.exists)
        app.buttons["save"].tap()
        XCTAssertTrue(app.staticTexts["saved"].waitForExistence(timeout: 4))
        XCTAssertEqual(seats.value as? String, "32")
        XCTAssertFalse(app.buttons["save"].isEnabled)
        capture("saved")
    }

    @MainActor
    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}
