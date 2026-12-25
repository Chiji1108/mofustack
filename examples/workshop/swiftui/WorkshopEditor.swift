import MofuSchema
import SwiftUI

@main
struct WorkshopEditor: App {
    var body: some Scene {
        WindowGroup {
            Editor()
                .tint(.ink)
                .preferredColorScheme(.light)
        }
    }
}

private extension Color {
    static let ink = Color(red: 0.08, green: 0.25, blue: 0.2)
    static let paper = Color(red: 0.97, green: 0.97, blue: 0.95)
    static let stamp = Color(red: 0.68, green: 0.19, blue: 0.11)
}

struct Editor: View {
    static let sample = Event(title: "Woodblock Printing", email: "studio@example.org",
                              capacity: 12, startsOn: "2028-03-12", endsOn: "2028-03-14")

    @State private var editor = EventForm.edit(sample)
    @State private var japanese = false
    @State private var savedOnce = false
    @FocusState private var focused: String?

    private func save() {
        do {
            try editor.commit()
            savedOnce = true
            focused = nil
        } catch {
            if case let .key(key) = error.issues.first?.path.first { focused = key }
        }
    }

    var body: some View {
        let draft = editor.draft
        let dirty = editor.isDirty
        let issues = editor.issues
        let fields = EventForm.Fields.self
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Image(systemName: "square.stack.3d.up.fill")
                        .foregroundStyle(Color.stamp).font(.title2)
                    Text("Print Club").font(.headline)
                    Spacer()
                    Button(japanese ? "EN" : "日本語") { japanese.toggle() }
                        .buttonStyle(.bordered).accessibilityIdentifier("language")
                }
                Text(japanese ? "ワークショップの編集" : "Edit workshop")
                    .font(.system(.largeTitle, design: .serif, weight: .medium))
                    .minimumScaleFactor(0.75).lineLimit(1)
                field(japanese ? "タイトル" : "Workshop title", $editor.draft.title,
                      fields.title.name, fields.title.issues(in: issues))
                field(japanese ? "連絡先メール" : "Contact email", $editor.draft.email,
                      fields.email.name, fields.email.issues(in: issues), .emailAddress)
                field(japanese ? "定員" : "Seats", $editor.draft.capacity,
                      fields.capacity.name, fields.capacity.issues(in: issues), .numbersAndPunctuation)
                HStack(spacing: 16) {
                    day(japanese ? "開始日" : "Start date", $editor.draft.startsOn, fields.startsOn.name)
                    day(japanese ? "終了日" : "End date", $editor.draft.endsOn, fields.endsOn.name)
                }
                if let error = fields.endsOn.issues(in: issues).first {
                    hint(error, fields.endsOn.name)
                }
                if issues.isEmpty {
                    HStack {
                        Image(systemName: "ticket")
                        Text(draft.title).lineLimit(1)
                        Spacer()
                        Text(draft.capacity + (japanese ? " 名" : " seats"))
                            .monospacedDigit().lineLimit(1)
                    }
                    .font(.subheadline.weight(.medium))
                    .padding().background(Color.ink.opacity(0.065), in: .rect(cornerRadius: 14))
                }
            }
            .padding(24)
            .frame(maxWidth: 600)
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 10) {
                Divider()
                if !dirty && savedOnce {
                    Label(japanese ? "保存しました" : "Changes saved", systemImage: "checkmark.circle.fill")
                        .font(.subheadline).accessibilityIdentifier("saved")
                }
                HStack(spacing: 16) {
                    Button(japanese ? "元に戻す" : "Discard") {
                        editor.reset()
                        savedOnce = false
                        focused = nil
                    }.accessibilityIdentifier("discard")
                    Button(action: save) {
                        Text(japanese ? "変更を保存" : "Save changes")
                            .frame(maxWidth: .infinity)
                            .foregroundStyle(dirty ? Color.white : Color.ink.opacity(0.68))
                    }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("save")
                }
                .disabled(!dirty).controlSize(.large).padding(.horizontal, 24)
            }
            .padding(.bottom, 12)
            .background(Color.paper)
        }
        .foregroundStyle(Color.ink)
        .background(Color.paper.ignoresSafeArea())
        .environment(\.locale, Locale(identifier: japanese ? "ja_JP" : "en_US"))
    }

    private func field(_ title: String, _ text: Binding<String>, _ key: String,
                       _ issues: [MofuIssue], _ keyboard: UIKeyboardType = .default) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .firstTextBaseline) {
                Text(title).font(.subheadline.weight(.semibold)).layoutPriority(1)
                if let error = issues.first {
                    Spacer(minLength: 8)
                    hint(error, key).multilineTextAlignment(.trailing)
                }
            }
            TextField(title, text: text)
                .accessibilityIdentifier(key)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(keyboard)
                .focused($focused, equals: key)
                .submitLabel(.done)
                .padding(13)
                .background(.white, in: .rect(cornerRadius: 11))
                .overlay(RoundedRectangle(cornerRadius: 11).stroke(
                    issues.isEmpty ? Color.ink.opacity(0.26) : Color.stamp))
        }
    }

    private func hint(_ issue: MofuIssue, _ key: String) -> some View {
        let order = japanese ? "終了日は開始日以降を選んでください。" : "Choose the start date or a later date."
        let message = issue.code == "compare.gte" ? order : issue.message(japanese ? .ja : .en)
        return Text(message).font(.footnote).foregroundStyle(Color.stamp)
            .accessibilityIdentifier(key + "-error")
    }

    private func day(_ title: String, _ value: Binding<String>, _ key: String) -> some View {
        let iso = Date.ISO8601FormatStyle().year().month().day()
        let date = Binding<Date>(
            get: { (try? iso.parse(value.wrappedValue)) ?? .now },
            set: { value.wrappedValue = iso.format($0) }
        )
        return VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.subheadline.weight(.semibold))
            DatePicker(title, selection: date, displayedComponents: .date)
                .labelsHidden().accessibilityIdentifier(key)
                .environment(\.timeZone, .gmt)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}
