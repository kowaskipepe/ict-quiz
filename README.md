# ICT Quiz Time

A small quiz website for one student. It runs as plain HTML, CSS and JavaScript, with no build step and no server.

- `index.html` is the student site. It shows topics, a timer that starts on **Start** and stops on the last answer, a score with stars, and a review of every answer.
- `admin.html` is your editor. Use it to add, edit, reorder or delete chapters, subsections and questions. **Save & publish** writes `data/quiz.json` to GitHub.
- `data/quiz.json` holds every question and setting.

## Put it online (GitHub Pages, free)

1. On github.com, create a new **public** repository, for example `ict-quiz`.
2. Open **Add file → Upload files**. Drag in everything from this folder: `index.html`, `admin.html`, `.nojekyll`, and the `css`, `js` and `data` folders. Then click **Commit**.
3. Go to **Settings → Pages**. Under Source, pick **Deploy from a branch**, then branch **main** and folder **/ (root)**, and click **Save**.
4. After about a minute the site is live at `https://YOUR-USERNAME.github.io/ict-quiz/`. Send that link to the student.

## Turn on the admin editor

1. On GitHub, go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
   - Repository access: **Only select repositories → ict-quiz**
   - Permissions: **Contents → Read and write**
2. Open `https://YOUR-USERNAME.github.io/ict-quiz/admin.html`, click **GitHub settings** and paste the token. The owner and repository fill in automatically.
3. Edit the questions, then click **Save & publish**. The student site updates about a minute later.

The token is saved only in the browser you use. Click **Forget token** on shared computers.

## Adding questions quickly

In the admin, open a subsection and use **Paste many**:

```
1. Which part is the brain of the computer?
a) Monitor
b) CPU *
c) Mouse
Explain: The CPU controls everything.
Hint: It is inside the system unit.
Challenge
```

Put a blank line between questions and mark the correct option with `*`. The `Explain`, `Hint` and `Challenge` lines are optional.

## Notes

- Best scores are saved on the student's own device.
- Free GitHub Pages needs a public repository, so anyone who opens `data/quiz.json` directly can see the answers.
