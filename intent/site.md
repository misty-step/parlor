# Evaluate Parlor, read the guides and check the site

4. **US-004 · Size up Parlor from its website**

   As a prospective game maker, I can judge fit before installing anything.

   1. Gather shows an open seat; Play shows a frozen lineup with Jo watching; Again
      shows Jo seated for the next match. Selected controls expose their pressed
      state. These are demonstrations, not actual shared rooms.
   2. Dealing a new code in Gather uses US-001's alphabet and length, changes the code,
      and announces a status beginning `Dealt <code>.` with its updated accessible
      room-code label. Dealing is disabled outside Gather.
   3. Each featured game offers public play and source links. Play opens the
      named game without an account. The linked source uses Parlor. The
      catalog owns the inventory. Do not fabricate metrics or testimonials.
   4. Reduced-motion visitors can view every demonstration state without movement,
      including code changes. The example bluff can reveal truth or a named author's
      bluff and reset; code-example tabs display only the selected example.

***

12. **US-012 · Find and reuse documentation without an account**

    As a human or coding agent, I can find focused setup/reference guidance and obtain
    plain text without scraping a rendered page.

    1. Documentation offers HTML pages and corresponding Markdown routes. `/llms.txt`
       indexes guides; `/llms-full.txt` includes the skill and full guides; `/skill.md`
       serves the maintained owner skill. Guidance must be compared with the installed
       source pin; downloading it is not installation or deployment authorization.
    2. Search opens from its control, `/` outside editing fields, or Ctrl/Cmd+K, focuses
       the query, and searches title, description, and body for every query term. It
       returns at most eight links, ranking title matches above description matches.
       Empty/no-result queries have explanatory messages; load failure says
       `Search could not load. Browse the documentation below.` Arrow keys navigate
       results and Enter from the query opens the first result.
    3. Copy controls copy a code block, page Markdown, or section link and announce
       success. Clipboard failure reports `Copy failed. Select the text instead.`;
       code-block failure selects the code. A page-fetch failure offers its Markdown
       link rather than claiming success. Mobile navigation can be closed with Escape
       and restores its summary focus.
    4. Search-index and page-Markdown load failures reach the owned error intake with
       the deployment environment and source release, at most once per operation per
       page load. Reports contain no search text, URLs/query strings, page/clipboard
       content, cookies, or credentials. Reporting failure never delays the fallback
       or prevents a successful retry of the documentation action.

13. **US-013 · Read the source release history**

    As a game maker, I can reach the changelog from desktop or phone navigation,
    read the source version and changes included in this site build, and follow the
    same notes as Markdown or GitHub Releases. Before the first generated release,
    the page says no release has been generated, rather than inventing history.
    The version does not claim the private packages are published to npm.

14. **US-014 · See the website in my system's light or dark appearance**

    As a visitor, I read the website in the appearance my device already uses.

    1. Without a choice to make or save, pages use the system's light or dark
       preference when they load and follow a change while open, without reloading.
    2. Both appearances keep text, controls, focus indicators, code, and the
       demonstrations readable. Game showcases keep each game's own colors.

15. **US-015 · Check that the deployed site is up and which release it runs**

    As a Misty Step operator or uptime monitor, I can request `GET` or `HEAD
    /api/health` on the site and receive HTTP 200 JSON, never cached
    (`Cache-Control: no-store`), with `status: "ok"`, `service: "parlor"`, the
    deployment `environment`, and the source `release`.

    1. `environment` is only ever one of `production`, `preview`, `staging`,
       `development`, `test`, or `local` (`prod` and `dev` map to their full names);
       any other configured value reports `development`.
    2. `release` is only ever a lowercased 7–40 character commit SHA or a clean
       semantic version, otherwise the source package version. Configured URLs,
       credentials, or other strings are never reflected.
    3. Every other route stays a static asset; Worker observability is enabled.

***

20. **US-020 · Find a game at the table**

    Visitors can go directly to playable Misty Step games and their source, understand which parts of Parlor each uses, and choose a light, dark or system appearance that follows them from the invitation through the guides. Each game retains its own rooms.
