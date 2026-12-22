package dev.mofustack.editor

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.mofustack.generated.Event
import dev.mofustack.generated.EventForm
import dev.mofustack.generated.MofuIssue
import dev.mofustack.generated.MofuLocale
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

private val Ink = Color(0xFF153E32)
private val Paper = Color(0xFFF8F7F2)
private val Stamp = Color(0xFFAC3622)
private val Sample = Event("Woodblock Printing", "studio@example.org", 12, "2028-03-12", "2028-03-14")
private val EventSaver = listSaver<Event, String>(
    save = { listOf(it.title, it.email, it.capacity.toString(), it.startsOn, it.endsOn) },
    restore = { EventForm(it[0], it[1], it[2], it[3], it[4]).validated().getOrNull() },
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(
                primary = Ink, error = Stamp, surface = Paper, onSurface = Ink, background = Paper,
            )) { Editor() }
        }
    }
}

@Composable
private fun Editor() {
    var saved by rememberSaveable(stateSaver = EventSaver) { mutableStateOf(Sample) }
    val title = rememberTextFieldState(saved.title)
    val email = rememberTextFieldState(saved.email)
    val capacity = rememberTextFieldState(saved.capacity.toString())
    var startsOn by rememberSaveable { mutableStateOf(saved.startsOn) }
    var endsOn by rememberSaveable { mutableStateOf(saved.endsOn) }
    var japanese by rememberSaveable { mutableStateOf(false) }
    var savedOnce by rememberSaveable { mutableStateOf(false) }
    val focus = LocalFocusManager.current

    // TextFieldState owns selection and composition. The generated form owns conversion.
    val draft = EventForm(title.text.toString(), email.text.toString(), capacity.text.toString(), startsOn, endsOn)
    val editor = remember(saved, draft) { EventForm.edit(saved, draft) }
    val issues = remember(editor) { editor.issues }
    val dirty = editor.isDirty
    val locale = if (japanese) MofuLocale.JA else MofuLocale.EN
    val fields = EventForm.Fields
    fun label(en: String, ja: String) = if (japanese) ja else en

    fun restore(event: EventForm) {
        focus.clearFocus()
        title.setTextAndPlaceCursorAtEnd(event.title)
        email.setTextAndPlaceCursorAtEnd(event.email)
        capacity.setTextAndPlaceCursorAtEnd(event.capacity)
        startsOn = event.startsOn
        endsOn = event.endsOn
    }

    Surface(Modifier.fillMaxSize()) {
        Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 24.dp)) {
            Column(
                modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("≋", color = Stamp, style = MaterialTheme.typography.headlineLarge)
                    Spacer(Modifier.width(10.dp))
                    Text("Print Club", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.weight(1f))
                    FilledTonalButton(
                        onClick = { japanese = !japanese }, modifier = Modifier.testTag("language"),
                        colors = ButtonDefaults.filledTonalButtonColors(containerColor = Ink.copy(alpha = 0.1f), contentColor = Ink),
                    ) { Text(label("日本語", "EN")) }
                }
                Text(label("Edit workshop", "ワークショップの編集"), fontFamily = FontFamily.Serif,
                    style = if (japanese) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.headlineLarge)
                Entry(title, fields.title.name, label("Workshop title", "タイトル"), fields.title.issuesIn(issues), locale)
                Entry(email, fields.email.name, label("Contact email", "連絡先メール"),
                    fields.email.issuesIn(issues), locale, KeyboardType.Email)
                Entry(capacity, fields.capacity.name, label("Seats", "定員"),
                    fields.capacity.issuesIn(issues), locale, KeyboardType.Number)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Day(label("Start date", "開始日"), startsOn, japanese, Modifier.weight(1f)) { startsOn = it }
                    Day(label("End date", "終了日"), endsOn, japanese, Modifier.weight(1f)) { endsOn = it }
                }
                fields.endsOn.issuesIn(issues).firstOrNull()?.let {
                    Text(if (it.code == "compare.gte") label("Choose the start date or a later date.",
                        "終了日は開始日以降を選んでください。") else it.message(locale), color = Stamp)
                }
                if (issues.isEmpty()) {
                    Surface(color = Ink.copy(alpha = 0.065f), shape = MaterialTheme.shapes.medium) {
                        Row(Modifier.fillMaxWidth().padding(16.dp)) {
                            Text(draft.title, Modifier.weight(1f), overflow = TextOverflow.Ellipsis, maxLines = 1)
                            Text(draft.capacity + label(" seats", " 名"))
                        }
                    }
                }
            }
            HorizontalDivider()
            if (!dirty && savedOnce) {
                Text(label("Changes saved", "保存しました"), Modifier.testTag("saved")
                    .align(Alignment.CenterHorizontally).padding(top = 8.dp))
            }
            Row(Modifier.padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                TextButton(onClick = { restore(editor.reset().draft); savedOnce = false },
                    enabled = dirty, modifier = Modifier.testTag("discard")) {
                    Text(label("Discard", "元に戻す"))
                }
                Button(
                    onClick = {
                        editor.commit().onSuccess {
                            saved = it.saved
                            restore(it.draft)
                            savedOnce = true
                        }
                    },
                    modifier = Modifier.testTag("save").weight(1f), enabled = dirty,
                ) { Text(label("Save changes", "変更を保存")) }
            }
        }
    }
}

@Composable
private fun Entry(
    state: TextFieldState, key: String, label: String, issues: List<MofuIssue>, locale: MofuLocale,
    keyboard: KeyboardType = KeyboardType.Text,
) {
    val error = issues.firstOrNull()
    OutlinedTextField(
        state = state,
        label = { Text(label) },
        modifier = Modifier.fillMaxWidth().testTag(key),
        lineLimits = TextFieldLineLimits.SingleLine,
        shape = MaterialTheme.shapes.medium,
        isError = error != null,
        supportingText = if (error == null) null else {
            { Text(error.message(locale), Modifier.testTag("$key-error")) }
        },
        keyboardOptions = KeyboardOptions(keyboardType = keyboard),
    )
}

@Composable
private fun Day(label: String, value: String, japanese: Boolean, modifier: Modifier, onPick: (String) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelLarge)
        OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) { Text(value) }
    }
    if (open) {
        val picker = rememberDatePickerState(
            initialSelectedDateMillis = LocalDate.parse(value).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
        )
        DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton(onClick = {
                    picker.selectedDateMillis?.let {
                        onPick(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString())
                    }
                    open = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { open = false }) { Text(if (japanese) "キャンセル" else "Cancel") } },
        ) { DatePicker(state = picker) }
    }
}
