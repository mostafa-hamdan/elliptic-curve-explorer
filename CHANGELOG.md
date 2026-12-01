# Changelog

All changes a user can see are listed here, newest first.

## 1.0.0 (1 December 2026)

The final release for the course.

### Changed

- The team is named in full wherever it appears (Home, Help → About, the README): Mostafa
  Hamdan, Maroune El Hage, Dimitri Antypas and Maher Karam, with the course line "EECE
  455/632 Cryptography and Network Security, Fall 2026, American University of Beirut".
- Learn has one topic per page, ten in all, with a numbered list at the side (a drop-down
  on phones) and Previous and Next: elliptic curves, adding points, the point at infinity
  and inverses, scalar multiplication, why it is hard to reverse, key exchange (ECDH),
  encryption, the tampering lab, ECC in real life, and Test yourself. Each topic's "Try it
  yourself" opens the same example in the Explorer or on the Encrypt page.
- Practice is now Test yourself, the last Learn topic; /practice leads there. The tampering
  lab moved from the Encrypt page to its own Learn topic, whose "Try it in the tool" opens
  Manipulate with "PAY 10" ready to change. The top menu is Explorer, Encrypt, Learn, Help.
- The Encrypt page is calmer: a compact "Curve and keys" bar, then four tabs (Encrypt,
  Manipulate, Decrypt, Key exchange), each with its own address (/encrypt/manipulate and so
  on). Work in one tab is kept while you visit another. One "Show the steps" switch, off at
  first, replaces the Tool and Learn modes; the lecture example turns it on. "Send to Bob"
  and "Manipulate it" open the matching tab.
- The Explorer's "Going backwards" panel on the Multiply tab is closed until you open it
  (the Learn topic on the discrete logarithm opens it directly). Buttons follow one rule
  across the app: one filled button per card for the main action, bordered buttons for the
  others, and plain ones only for icons and toolbars.
- The home page is now a short introduction, three large cards leading to the Explorer,
  Encrypt and Learn, and the team. Its former sections (features, how it works, security,
  questions, about) live in Help.
- Help has one page per section, with a side menu (a drop-down on phones): Getting started,
  Questions and answers, Troubleshooting, Keyboard shortcuts, How it works, Security design,
  Limitations and About. /limitations and /security still work and lead there. On phones
  the main menu has its own row, so every item shows.
- AI mode uses OpenAI only: the setting for choosing a provider and the second provider
  are gone. Without OPENAI_API_KEY the offline helper answers, as before.

### Fixed

- The home page's Encrypt card shows the Encrypt tab, not a copy of the Manipulate picture.
- SECURITY.md names the database variables the hosted site really uses (TURSO_DATABASE_URL
  and TURSO_AUTH_TOKEN from the Turso integration).
- The page no longer jumps a moment after it opens: the guest banner's place is kept while
  the sign-in check runs, and the main fonts are fetched together with the page.
- Proofreading: Learn writes the working exactly as the Explorer does (R ← 2R, −164 without
  brackets, −(nB·C1)), "C1 = kG, C2 = Pm + kPB" no longer reads like a product, apostrophes
  are typographic everywhere, numbers are grouped (1,000), and texts that still pointed to
  the old Encrypt cards or "manipulation lab" now name the tabs and the tampering lab.
- The two small checkboxes in the real-number view have more room around them for a finger.
- Shared links now show a preview (title, description and a picture) in chats and email,
  and phones get a proper home-screen icon.
- Each Encrypt tab has its own browser tab title, and an unknown Encrypt address is titled
  "Page not found".
- On the hosted site, a missing file such as /favicon.ico is a real 404 instead of the
  website's page.
- Setup: the time it takes the first time is stated honestly (a few minutes of
  downloading), npm no longer warns about esbuild's install script, and the README gives
  the Windows commands for choosing another port.
- A new page now opens at the top, instead of at the scroll position of the page before.
- Dragging P or Q in the real-number view follows the curve smoothly: the point is the one
  nearest to the cursor on screen, so it goes around the vertical turn, between the two
  halves, and onto the closed loop when the curve has two parts.
- Signing out no longer leaves an uncaught error in the console when the browser drops the
  request (some browsers do when you leave the page at once); the session is re-read instead.

### Added

- The Multiply tab can go backwards: find k from P and Q by trying P, 2P, 3P, … (the
  lecture's E23(9, 17) example gives k = 9), and measure double-and-add against adding P
  k − 1 times, estimated in years for a 256-bit k.
- Key exchange (ECDH) on the Encrypt page: Alice and Bob reach the same point aB = bA.
- A fifth Learn ECC topic, "Encryption with ECC": keys, encrypting and decrypting the lecture
  example on E67(2, 3), Koblitz encoding, and what ElGamal does not protect.
- Help, the landing FAQ, the Limitations page, the tour, README and SECURITY.md now cover the
  Encrypt page, Manipulate and the real-number view.
- The Encrypt page opens as a working tool (Tool mode) with Encrypt, Manipulate and Decrypt
  each one click away; Learn mode and the guided lab are optional.
- Manipulate works on any ciphertext, just encrypted or pasted: edit C1 or C2, add a point D
  to C2, replace known content with chosen content without the key (on large curves the
  whole chunk a point holds must be known), and drop, repeat or reorder pairs. It gives the
  changed ciphertext with Copy and Download, and decrypts the original and the changed
  version side by side with the differences marked.
- A tampering lab on the Encrypt page: Alice sends "PAY 10" on E179(2, 7) and you play Eve
  without the private key. Edit a pair, add a point D to C2, turn "PAY 10" into "PAY 90" from
  the known text, drop, repeat or reorder pairs, forge a new message with the public key,
  and read everything when one k was reused. Bob's screen shows what he decrypts, with no
  warning, and the lab ends with the lesson: ElGamal hides content but not changes, so real
  systems add ECDSA or authenticated encryption as in ECIES.
- A real-number view in the Explorer (All points → Picture → Real numbers): drag P and Q
  along the curve, see the chord or tangent, −R, the reflection to R and the vertical line to
  O, with live coordinates, signed a and b, zoom and pan. It includes the lecture example
  y² = x³ + 73 with (2, 9) + (3, 10) = (−4, −3), and "Double R" for (72, 611). Curves too
  large to list show their shape, rescaled and marked as not to scale.
- The Add tab draws the addition mod p: the line y ≡ λx + c wrapping around the square,
  −R and the reflection to R, with a "Show the line" switch. The same picture appears on the
  Learn page and in the encryption working on small curves.
- "Confirm it's you": changing the password, turning two-factor authentication on or off,
  making new recovery codes and deleting the account now ask for the password (and a code
  when 2FA is on) in one dialog, then allow security changes for 10 minutes in that
  browser. The server enforces it, limits wrong attempts, and "Ask again now" ends it early.
  The separate password boxes on each card are gone.
- The Recent activity list also shows failed sign-ins, confirmations, signing out and
  browsers signed out from another one.
- The Security center recommends turning on two-factor authentication while it is off, and
  takes new recovery codes and the 2FA set-up key off the screen when you switch tabs.
- Sign-up and the Limitations page say the email address is only a sign-in name: it is
  never checked and never written to.
- The assistant's AI mode uses OpenAI. The panel and the Security page say when questions
  leave the server.
- AI answers are checked in code: every point and every value after "=" or "≡" must come
  from the engine. A failing answer gets one retry, then the offline helper answers.
- The OpenAI model is `gpt-6-luna` by default, with the reasoning effort as a setting
  (`OPENAI_REASONING_EFFORT`, `low` by default).
- A daily cap on AI questions across all users (`AI_DAILY_LIMIT`, 50 by default). When it
  is reached, everyone gets the offline helper with a short notice until midnight UTC.

- A landing page at `/` with an animated chord-and-tangent picture, real screenshots of
  each feature, how it works, security, questions and answers, and an About section. The
  Explorer moved to `/explorer` and never asks for a sign-in.
- Four "Learn ECC" topic pages (`/learn/...`) with worked examples computed by the engine.
- Guests see a closable banner, and Save explains that saving needs an account; after
  signing in or up the app returns to the same screen and finishes the save.
- A new look: Fraunces for titles, Instrument Sans for text, a teal and coral palette in
  both themes, and a logo drawn from the curve y² = x³ − x + 1.
- The multiples animation has a Previous button, a clickable list and labeled dots.

### Changed

- Passwords rated below Fair are refused, and repeated letters, keyboard runs and
  sequences now lower the rating.
- American English throughout.

- Accounts (optional): sign-up with a password strength meter, sign-in, two-factor
  authentication with an authenticator app, ten recovery codes for a lost password, a
  Security center (password, 2FA, recovery codes, sessions, activity, delete account),
  saved curves and points, and a history of calculations with one-click reload.
- Assistant: offline helper (built-in answers, inverse and prime checks, "explain my last
  result" from the engine's steps) and an optional AI mode backed by the same engine.
- Practice mode that checks hand-worked steps and points to the first mistake.
- Learn page with the real-number picture next to the same addition mod p.
- Interactive plot (hover, click to choose P or Q, zoom, drag) and a multiples animation.
- Export: CSV of points, steps and tables; the plot as PNG; a printable report.
- Guided tour, Help and Security pages, display settings (theme, text size), keyboard
  shortcuts, Reset to example.
- `npm run setup`, `npm start` (opens the browser, finds a free port), and start files for
  Windows and macOS.

### Fixed

- Counts of one in summaries now read "1 addition", not "1 additions".
- Dialogs no longer submit a form around them; long working lines break between words.

### Added earlier (the three tasks)

- Curve setup for Ep(a, b) with live validation: prime check, reduction of a and b mod p,
  and rejection of singular curves, each with a clear message.
- Find all points: paged table including the point at infinity, total count, Hasse bound
  check and a plot (single dots for small p, a density view for larger p). The search
  runs in the background with a progress bar, for primes up to 200,000.
- Add two points, with the full hand-method working: which rule applies, the slope, the
  modular inverse by the extended Euclidean algorithm, x₃, y₃ and a final check.
- Multiply a point by a scalar with the double-and-add table. Any row opens to show the
  working of its doubling and addition. Works on 256-bit curves.
- Special cases explained on screen: O as the identity, P + (−P) = O, doubling a point
  with y = 0, k = 0, negative k, and oversized or non-numeric input.
- Example curves: five textbook curves, secp256k1 and NIST P-256, each with sample points.
- Points can be picked from the table or from a menu instead of being typed.
- Light and dark themes, following the system setting until one is chosen.
- Limitations page stating what the app cannot do and why.
- Project skeleton: TypeScript, lint and formatting rules, unit, property and browser
  tests, continuous integration, and a small web server with a health check.
