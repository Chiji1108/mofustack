package dev.mofustack.editor

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import org.junit.Rule
import org.junit.Test

class EditorTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test fun validateDiscardAndSave() = with(compose) {
        val seats = onNodeWithTag("capacity")
        val save = onNodeWithTag("save")
        save.assertIsNotEnabled()
        seats.performTextReplacement("-")
        onNodeWithText("Expected an integer.").assertExists()
        save.performClick()
        onNodeWithTag("saved").assertDoesNotExist()
        onNodeWithTag("discard").performClick()
        seats.assertTextContains("12")
        onNodeWithTag("language").performScrollTo().performClick()
        seats.performTextReplacement("201")
        onNodeWithText("200以下で入力してください。").assertExists()
        seats.performTextReplacement("0032")
        save.performClick()
        onNodeWithTag("saved").assertTextContains("保存しました")
        seats.assertTextContains("32")
        save.assertIsNotEnabled()
        activityRule.scenario.recreate()
        seats.assertTextContains("32")
        save.assertIsNotEnabled()
        Unit
    }
}
