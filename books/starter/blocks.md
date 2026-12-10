# Blocks

The backlog. One entry per page you intend to write, in any order. The `/block` skill
reads this to know what a page is about before it drafts anything, so the more honest
these lines are, the less you have to fix later.

Nothing here is printed. The page gets written from it.

Keep the four lines. They map onto the page:

- **What** becomes the explainer.
- **Use when** decides whether the page is even worth writing.
- **Action** becomes the box at the bottom of the page.
- **Band** tells the skill whether to draw a diagram or generate a photo.

---

## Part 1 · Your first part

#### SSRF
Security · diagram
- **What:** an attacker gives your app a link that points back at your own machine, so
  your app fetches something private and hands it over.
- **Use when:** your app fetches any URL a user gave it. **Skip when:** it never does.
- **Action:** "I fetch user-supplied URLs. Add an SSRF guard that blocks private IPs and
  unsafe schemes, re-checked when the address resolves."
- **Band:** diagram (attack: there and back across a trust boundary, red leak arrow)

#### Rate limiting
Security · diagram
- **What:** a flood of requests hits your app, so you cap how many are allowed in a
  window of time and turn the rest away.
- **Use when:** anyone can hit an endpoint like login, signup, or password reset.
  **Skip when:** the endpoint is only reachable by trusted code you already control.
- **Action:** "Add rate limiting to my login and password reset endpoints. Cap attempts
  per IP and per account, and return a clear retry-after response."
- **Band:** diagram (protection: a flood hits a gate, a few pass through, the rest are turned away)

---

<!-- Copy the shape above for your own pages.

#### <Title>
<Category> · <diagram|photo>
- **What:**
- **Use when:**  ... **Skip when:**
- **Action:**
- **Band:**
-->
