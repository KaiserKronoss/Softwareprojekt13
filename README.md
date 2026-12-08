# Softwareprojekt
Dies ist eine von ChatGPT geschriebene Anleitung.
Wenn ihr euch unsicher seid, was zu tun ist, fragt lieber jemanden.

Diese README erklärt, wie wir **gemeinsam mit Git und GitHub arbeiten**. Sie richtet sich ausdrücklich auch an alle, die GitHub noch nie benutzt haben. Lies sie bitte vor deiner ersten Änderung einmal durch.

> **Kurzregel:** Arbeite in deinem **eigenen Branch**, committe kleine, verständliche Änderungen und erstelle danach einen **Pull Request**. Nicht einfach direkt auf `main` arbeiten.

## 1. Git oder GitHub – was ist der Unterschied?

- **Git** verwaltet verschiedene Versionen des Codes auf deinem Computer.
- **GitHub** speichert unser gemeinsames Repository online und hilft beim Zusammenarbeiten.
- Ein **Repository (Repo)** ist der Projektordner mit seiner Versionsgeschichte.
- Ein **Branch** ist ein separater Entwicklungszweig, auf dem du Änderungen machen kannst.
- Ein **Commit** speichert einen Zwischenstand deiner Änderungen.
- Ein **Pull Request (PR)** ist die Bitte, deinen Branch in `main` zu übernehmen – mit Möglichkeit zur Überprüfung.

## 2. Einmalig einrichten

1. Erstelle einen Account auf [github.com](https://github.com/).
2. Lass dich zum Repository einladen und **akzeptiere die Einladung**.
3. Installiere [Git](https://git-scm.com/downloads). Unter Windows eignet sich **Git Bash**; in VS Code kannst du auch das integrierte Terminal verwenden.
4. Optional: Installiere [Visual Studio Code](https://code.visualstudio.com/).
5. Öffne ein Terminal und prüfe, ob Git funktioniert:

   ```bash
   git --version
   ```

6. Hinterlege deinen Namen und die E-Mail-Adresse, die du für deine Commits verwenden möchtest:

   ```bash
   git config --global user.name "Dein Name"
   git config --global user.email "deine-mail@example.com"
   ```

> **Anmeldung:** Bei HTTPS fragt GitHub je nach Einrichtung nach einer Anmeldung über den Browser bzw. einen Credential Manager. Ein normales GitHub-Passwort funktioniert **nicht** als Git-Passwort für `push` über HTTPS. Alternativ könnt ihr SSH einrichten.

## 3. Repository herunterladen (nur beim ersten Mal)

Öffne das Repository auf GitHub, klicke auf **Code**, kopiere die **HTTPS-URL** und führe im Terminal aus:

```bash
git clone https://github.com/KaiserKronoss/Softwareprojekt13.git
cd Softwareprojekt13
```

 Danach kannst du den Ordner in deinem Editor öffnen.

**Wichtig:** `git clone` ist nur einmal nötig. Danach verwendest du `git pull`, um neue Änderungen zu laden.

## 4. So arbeiten wir im Team

### Schritt 1: `main` aktualisieren

Bevor du eine neue Aufgabe anfängst:

```bash
git switch main
git pull origin main
```

`main` ist unser gemeinsamer, möglichst funktionsfähiger Hauptstand. **Keine neuen Features direkt in `main` entwickeln.**

> `git switch main` kann scheitern, wenn du noch ungespeicherte Git-Änderungen hast. Committe sie auf deinem Arbeitsbranch oder frag nach, bevor du etwas veränderst.

### Schritt 2: Eigenen Branch anlegen

```bash
git switch -c feature/kurze-beschreibung
```

Beispiele:

- `feature/login`
- `fix/navigation`
- `docs/readme`

Für jede neue Aufgabe einen neuen Branch **vom aktuellen `main`** erstellen. So kommen sich Änderungen weniger in die Quere. 

Man kann auch in main programmieren, was ChatGPT sagt ist aber schon besserer Stil.

### Schritt 3: Code ändern und testen

Arbeite ganz normal in deinem Editor. Prüfe vor dem Commit, ob dein Code funktioniert, und teste die betroffenen Funktionen.

### Schritt 4: Änderungen kontrollieren und committen

```bash
git status
git diff
git add dateiname.py # oder git add ., wenn ihr alle geänderten Dateien commiten wollt
git commit -m "Login-Fehlermeldung verbessert"
```

- `git status` zeigt, welche Dateien verändert wurden.
- `git diff` zeigt die noch nicht vorgemerkten Änderungen.
- `git add dateiname.py` merkt **gezielt** eine Datei für den nächsten Commit vor.
- `git commit -m "..."` speichert diese Änderungen lokal.

Wenn du **wirklich alle** Änderungen übernehmen möchtest, kannst du `git add .` verwenden. Kontrolliere vorher aber mit `git status`, dass keine privaten Dateien oder versehentlichen Änderungen dabei sind.

**Gute Commit-Nachricht:** `Validierung für Registrierung ergänzt`  
**Schlechte Commit-Nachricht:** `update`, `zeug`, `fertig`

### Schritt 5: Branch auf GitHub hochladen

Beim ersten Hochladen deines neuen Branches:

```bash
git push -u origin feature/kurze-beschreibung
```

Danach reicht auf diesem Branch normalerweise:

```bash
git push
```

### Schritt 6: Pull Request erstellen

1. Öffne unser Repository auf GitHub.
2. Klicke auf **Compare & pull request** (oder auf **Pull requests → New pull request**).
3. Prüfe: **base = `main`**, **compare = dein Branch**.
4. Beschreibe kurz **was** du geändert hast und **wie** du es getestet hast.
5. Frage kurz Peter, oder notfalls jemanden anderen (z. B. Lennart)
6. Erst nach Review und erfolgreichem Testen wird der PR gemergt.

Wenn etwas am PR geändert werden soll, **bleib auf demselben Branch**: weitere Commits und `git push` aktualisieren den PR automatisch.

### Schritt 7: Nach dem Merge aufräumen

Nachdem dein PR in `main` übernommen wurde:

```bash
git switch main
git pull origin main
git branch -d feature/kurze-beschreibung
```

Den Remote-Branch kannst du normalerweise direkt auf GitHub über **Delete branch** löschen. `git branch -d` löscht nur den **lokalen** Branch und funktioniert nach einem regulären Merge. Danach für die nächste Aufgabe wieder einen neuen Branch erstellen.

## 5. Die wichtigsten Git-Befehle auf einen Blick

| Befehl | Bedeutung |
| --- | --- |
| `git status` | Zeigt den aktuellen Zustand und veränderte Dateien |
| `git branch` | Zeigt lokale Branches; `*` markiert den aktuellen |
| `git switch main` | Wechselt zum Hauptbranch |
| `git switch -c feature/name` | Erstellt einen Branch und wechselt dorthin |
| `git pull origin main` | Holt und integriert Änderungen von `main` **in den aktuellen Branch** |
| `git add DATEI` | Merkt eine Datei für den Commit vor |
| `git add .` | Merkt alle Änderungen im aktuellen Verzeichnis und Unterordnern vor |
| `git commit -m "Nachricht"` | Speichert vorgemerkte Änderungen lokal |
| `git push` | Lädt Commits auf den verbundenen Remote-Branch hoch |
| `git log --oneline -5` | Zeigt die letzten fünf Commits |
| `git diff` | Zeigt noch nicht vorgemerkte Änderungen |

> **Achtung:** `git pull origin main` wechselt **nicht** automatisch nach `main`! Kontrolliere vor Git-Befehlen am besten mit `git branch`, auf welchem Branch du stehst.

## 6. Regeln für die Zusammenarbeit

1. **Nicht direkt auf `main` pushen.** Änderungen sollen über Pull Requests laufen.
2. **Eine Aufgabe pro Branch.** Keine Mischung aus mehreren unabhängigen Features.
3. **Regelmäßig den aktuellen Stand holen.** Vor einem neuen Branch zuerst `main` aktualisieren.
4. **Kleine, nachvollziehbare Commits.** Lieber mehrere verständliche Schritte als einen riesigen Commit.
5. **Vor dem Push testen.** Kaputten Code nicht ungeprüft weitergeben.
6. **Nichts Geheimes hochladen.** Keine Passwörter, API-Keys, Tokens, privaten Zugangsdaten oder `.env`-Dateien mit echten Secrets committen.
7. **`.gitignore` beachten.** Build-Dateien, Abhängigkeiten, lokale Editor-Dateien und Konfigurationsgeheimnisse gehören normalerweise nicht ins Repo.
### 8. **Keine fremden Änderungen überschreiben.** Vor größeren Umbauten im Team absprechen, wer woran arbeitet.
### 9. **Keine gefährlichen Git-Befehle auf Verdacht.** Besonders bei `reset --hard`, `clean -fd`, `push --force` und `rebase` erst nachfragen.
10. **Fragen stellen.** Ein kurzer Hinweis im Team ist besser als versehentlich Arbeit zu verlieren.

## 7. Häufige Probleme

### „Ich weiß nicht, auf welchem Branch ich bin.“

```bash
git branch
git status
```

Der Branch mit `*` ist der aktuelle.

### „Git sagt, ich habe uncommittete Änderungen.“

Sieh dir zuerst `git status` und `git diff` an. Wenn die Arbeit behalten werden soll, committe sie auf dem passenden Branch. **Nicht einfach Dateien löschen oder mit `reset --hard` zurücksetzen.**

### „Mein `push` wird abgelehnt.“

Mögliche Gründe: fehlende Zugriffsrechte, keine Anmeldung oder der Remote-Branch enthält Änderungen, die du noch nicht hast. Lies die genaue Fehlermeldung. **Kein `git push --force` verwenden.** Frag im Team nach, wenn du unsicher bist.

### „Es gibt einen Merge-Konflikt.“

Das passiert, wenn Git Änderungen an derselben Stelle nicht automatisch zusammenführen kann. Öffne die betroffenen Dateien im Editor, besprecht gegebenenfalls, welche Fassung richtig ist, und entfernt nach dem Zusammenführen alle Konfliktmarkierungen (`<<<<<<<`, `=======`, `>>>>>>>`). Teste den Code, bevor du die Auflösung commitest.

**Wenn du den Konflikt nicht verstehst: nicht raten, sondern Hilfe holen.**

### „Ich habe aus Versehen etwas Falsches committed.“

**Noch nicht gepusht?** Frag bei Unsicherheit zuerst nach. **Schon gepusht oder mit anderen geteilt?** Änderungen lieber in einem neuen Commit korrigieren, statt gemeinsame Historie umzuschreiben. Keine Force-Pushes.

### „Ich sehe meine Änderungen nicht auf GitHub.“

Ein Commit allein ist zunächst nur auf deinem Rechner. Prüfe mit `git status`, ob deine Änderungen committed sind, und lade den Branch anschließend mit `git push` hoch.

## 8. Checkliste vor jedem Pull Request

- [ ] Ich arbeite auf meinem eigenen Branch, nicht auf `main`.
- [ ] Meine Änderungen gehören zur beschriebenen Aufgabe.
- [ ] Ich habe den Code getestet.
- [ ] Ich habe `git status` geprüft.
- [ ] Es sind keine Secrets, temporären Dateien oder unnötigen Änderungen enthalten.
- [ ] Meine Commit-Nachrichten sind verständlich.
- [ ] Ich habe meinen Branch gepusht und den PR verständlich beschrieben.

## 9. Projektinformationen 

Der Sitzplan-Generator ist eine Browser-App aus HTML, CSS und JavaScript.
Zum lokalen Start im Projektordner einen Webserver öffnen:

```bash
python3 -m http.server 8000
```

Anschließend im Browser `http://localhost:8000` aufrufen.

- In der Klassenliste Namen hinzufügen oder eine `.xlsx`-Datei importieren. Die optionale Spalte **Kurs** ordnet die Schüler ihren Kursen zu. Die Spalten **Qualität** und **Quantität** übernehmen Noten als `--`, `-`, `0`, `+` oder `++`.
- Unter **Raum und Vorlagen** Raummaße und eine Tischanordnung wählen.
  Tische lassen sich einzeln hinzufügen, ziehen und drehen.
- Unter **Wunsch- und Vetopaare** Regeln anlegen. Über einen Stuhl oder das
  Sitzplatzmenü kannst du Personen platzieren, tauschen und fixieren.
- **Zufällig verteilen** füllt die übrigen Plätze. Unter **Export** kann der Sitzplan mit oder ohne Noten gedruckt oder als PDF gespeichert werden.
- Unter **Speichern und Dateien** kannst du Räume und Klassenlisten im Browser
  ablegen oder als JSON-Dateien austauschen. Der aktuelle Sitzplan wird bei
  Änderungen automatisch gespeichert.

**Aufgaben und Absprachen:** GitHub Issues, Edumaps, IServ

**Ansprechperson bei Git-Problemen:** Peter, Lennart, Google oder ein KI-Modell eurer Wahl, Tobias

---

**Merksatz:** `main` aktualisieren → neuen Branch erstellen → Code ändern und testen → `add` → `commit` → `push` → Pull Request → Review → Merge. <!-- 🚀 -->
