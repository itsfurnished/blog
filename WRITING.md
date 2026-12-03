# How itsFurnished blog articles are written

The writing rules for every article. Blog Studio sends the Rules and the article's Kind rules to
Claude with everything it writes, so changing a rule here changes how Claude writes. The site's
article format (front matter fields and the markdown-lite body) lives with the published copies
in `../app/blog/README.md`.

## The goal

The most useful place online for questions about furnished monthly living. Every article
serves at least one of: search discovery, AI assistant discovery, bringing on hosts or guests,
and industry authority. Answer the questions that matter completely; don't publish for volume.
The test for every article: a reader would find it useful even if they never sign up.

## Research

Research goes in the article's Research tab in Blog Studio. What good research covers:

- **Brief:** primary search phrase, search intent, audience, the reader's situation, the
  conversion goal, what will make this article better than what ranks now, internal links.
- **What people search:** web searches for the title's question and its variants. Note the
  "People also ask" questions and what the top results cover and miss.
- **What hosts and guests say:** search the Furnished Finder Facebook group
  (https://www.facebook.com/groups/furnishedfinder.travelnursehousing) through Claude in
  Chrome for 2–4 terms from the topic. Asking for this research step is the ask to use Chrome.
  Read the top posts and comments. Also check the 2026-02-28 scrape in
  `app/docs/raw/competitors/furnished_finder/facebook/` and, for Las Vegas, `playbook/cities/las-vegas/`.
- **Sources:** primary sources first (statutes, government pages, the company's own docs),
  each with its link and the date checked.
- **Product facts:** anything the article says about itsFurnished, checked against the code.
- **Open questions** for the editor, especially anything legal, tax, or insurance that needs an
  expert.

In published copy, the Facebook research shows up only as general, unattributed paraphrase
("some hosts say…"): never name the group or Furnished Finder in connection with it, never say
"scrape," cite comment counts, or list it in Sources. Never use figures from pages behind a login
or lead form (for example Furnished Finder's city stats); only public pages are citable.

Facebook rules: never record names, profile links, photos, or anything that identifies a
person. Paraphrase; quote only a few words, unattributed. Record the post's comment count as
the signal. Pause unevenly between page actions and stop at the first sign of a block or
warning.

## Rules

Sent to Claude with everything it writes, in this order of priority. When two
rules pull against each other, the higher one wins. Lessons learned from Stephen's edits
(`taste/lessons.md`) are sent with these and win over them.

1. **Answer the question in the first two sentences.** Plainly, with no wind-up. Assistants quote
   the opening.
2. **One question per article** (2026-12-02): the one in "What is this article about?". Cover
   only what the reader needs to act on the answer. Anything else is cut, or gets one link to the
   article that covers it.
3. **Every sentence earns its place.** It tells the reader something to do or know that they
   didn't already. Cut wind-ups ("This guide walks you through…"), restatements, summaries of what
   was just said, transitions, and generic advice anyone could give.
4. **Organized for scanning.** One idea per section and per paragraph. Paragraphs of 1 to 3
   sentences. Numbered steps when the reader acts in order, bullets for parallel items, a table
   when comparing. Headings say what the section answers.
5. **Plain and short** (2026-12-01): one idea per sentence, everyday words, no stacked clauses.
   Numbers only where the article is about the number; elsewhere state the takeaway.
6. **Facts come from the research only.** Link each where it appears and list every source under
   `## Sources` (only when the article cites something). No invented experiences, testimonials,
   quotes, or figures.
7. **Voice: trustworthy, inviting, no-fuss, aspirational.** Brand voice and vocabulary from
   `~/itsfurnished/docs/notes/product/brand.md` (sent to Claude with these rules): hosts say "listing," guests say "home"; serial commas;
   itsFurnished spelled that way. Fair housing: say who is welcome, never who isn't (occupation is
   fine; family status, age, and the like are not).
8. **itsFurnished in lasting, general terms:** a platform for furnished monthly stays, free to
   list, where hosts and guests deal directly (never "marketplace"); for hosts, "an additional channel that's free to
   list." One honest next step toward it at most. Never imply it collects rent, deposits, or any
   payment between people.
9. **Written to rank, never at the reader's expense.** The primary search phrase in the title,
   the first 100 words, and one `##` heading; `##` headings phrased as the questions people
   search; descriptive internal links. An FAQ only when real searches ask follow-ups the sections don't answer: 3 to 5 questions
   people actually type, each answered in 1 to 2 sentences.
10. **Minimum stay is 30 days,** the same floor as Furnished Finder and the itsFurnished app.

## Kind rules

Claude gets these too and applies the ones that fit the article.

### how-to

- Steps in the order the reader does them. Common mistakes only when they're part of the answer.
- Where hosts genuinely disagree, show both sides in a line each, then recommend one.

### product

- About the itsFurnished app itself. The app's code is the source of truth (Claude reads it while
  writing and reviewing); describe what the reader does in the screens' own words and order,
  never code names, and never a structure the app doesn't have.
- Product specifics are allowed here only (elsewhere rule 8 applies). Link each step to its own
  guide instead of explaining it.

### legal

Legal, tax, insurance, licensing, HOA, and statutes.

- Only report what a source says; never state a rule of our own. Attribute every legal claim in
  the sentence ("Nevada's NRS 118A.242 says…") and link the statute, code, or government page,
  with the date checked. No unsourced generalizations ("most states…").
- Never assume a law covers the reader's situation unless a source says so; tell the reader to
  ask whether it applies to them. Where the answer is open, say so and send them to a local
  professional.
- Stay in our lane: say what to check, show the cutoff or figure, link the source or office. No
  walkthroughs of lookup tools, clause-by-clause statute detail, or day-counting mechanics. Local
  stay-length laws are quoted from their source, never turned into our own minimum.

### data

- Public data until we have our own (2026-11-30): government and other public datasets (HUD,
  Census, BLS, GSA, NOAA, public rent indexes, published surveys), never Furnished Finder.
- Name each dataset, its date, and what it measures; label asking vs. booked prices, listings vs.
  demand, and unfurnished vs. furnished. Keep the method and calculations in the research.
- One simple figure per sentence.

### comparison

- Fair: include the competitor's real advantages, say that itsFurnished wrote it, and never claim
  a feature itsFurnished doesn't have yet.
- Every claim about a competitor (fees, policies, features) links to that company's own page,
  listed in Sources, with the date checked in the research.

## Before it goes live

Check before publishing:

- [ ] It answers a real question a host or guest has.
- [ ] The answer is complete and actionable.
- [ ] It adds something beyond summarizing what already ranks.
- [ ] Every statistic and factual claim is verified in the article's research.
- [ ] Authoritative sources are linked where they matter.
- [ ] Examples, data, tools, or firsthand insight are there where useful.
- [ ] No invented experiences, testimonials, or quotes.
- [ ] No unneeded self-promotion.
- [ ] Reviewed for accuracy, clarity, and originality.
- [ ] It sounds like itsFurnished: trustworthy, inviting, no-fuss, aspirational.
- [ ] A reader would find it useful even if they never sign up.

## Measuring

Once Search Console and the PostHog events overhaul are in (see
`docs/notes/engineering/initiatives/2026_10_24_llm_seo.md`): impressions and non-branded
clicks, AI assistant referrals, referring domains, and the business numbers, which matter most:
host signups, listings published, guest signups, and requests sent from each article.
