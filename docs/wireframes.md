# UI/UX wireframes

Mobile-first: every screen is usable at 375 px and scales to a fixed-sidebar desktop layout.
Desktop uses a 240 px sidebar; mobile uses a top bar with a slide-out menu plus a bottom tab bar
(Dashboard · Leads · Cases · Tasks).

## Staff shell

```
Desktop                                     Mobile
┌────────┬─────────────────────────────┐    ┌───────────────────────┐
│ Maple  │ Page title      [action]    │    │ ☰  Maple        [+]   │
│        ├─────────────────────────────┤    ├───────────────────────┤
│ Dash   │                             │    │ Page title            │
│ Leads  │   content cards / table     │    │ stacked cards         │
│ Cases  │                             │    │                       │
│ Tasks  │                             │    │                       │
│ Calls  │                             │    ├───────────────────────┤
│ Consul │                             │    │ ⌂    ☺    ▤    ✓      │
│ Retain │                             │    └───────────────────────┘
│ Autom. │                             │
│ Settin │                             │
└────────┴─────────────────────────────┘
```

## Dashboard

```
[ Open leads 42 ] [ Active cases 18 ] [ Conversion 31% ] [ Contracted $96,500 ]
┌ Lead sources ─────────────┐ ┌ Tele-caller load ────────────┐
│ Meta ads      18 ▓▓▓▓▓▓   │ │ Aisha   12 leads · 68% conn. │
│ WhatsApp      11 ▓▓▓▓     │ │ Dev      9 leads · 54% conn. │
│ Walk-in        6 ▓▓       │ └──────────────────────────────┘
└───────────────────────────┘
┌ Upcoming deadlines ───────┐ ┌ Filing pipeline ─────────────┐
│ Biometrics — 3 days       │ │ Document collection 7        │
│ PR portal — 9 days        │ │ Forms in prep       4        │
└───────────────────────────┘ └──────────────────────────────┘
```

## Leads list / lead record

```
[search] [status ▾] [source ▾] [tele-caller ▾]          [+ New lead]
LEAD-000123 · Rahul Verma · Meta ads · NEW · Aisha · 82 · 2 Aug

┌ Rahul Verma  LEAD-000123 ────────────────────────────────────┐
│ Express Entry · score 82 · owner Aisha (locked 🔒)           │
│ [ Call via Twilio ] [ Log outcome ] [ Book consultation ]    │
│ [ Send retainer ]                                            │
├ AI triage ─────────── │ Timeline ────────────────────────────┤
│ case type, priority,  │ call · email · note · appointment    │
│ missing info, next    │                                      │
└──────────────────────────────────────────────────────────────┘
```

## Case / filing workspace

```
┌ EXPRESS ENTRY · EE-2025-0042 ────────────────────────────────┐
│ status IN_PROGRESS · stage [Document collection ▾]           │
│ filing manager [Grace Filer ▾] · fee $5,500 · risk MEDIUM    │
├ Checklist ───────────────────────────────────────────────────┤
│ ☑ Passport            received                               │
│ ☐ IELTS results       requested   due in 6 days              │
│ ☐ Employment letters  outstanding [ Request documents ]      │
├ Deadlines · Tasks · Documents · AI summary ──────────────────┤
└──────────────────────────────────────────────────────────────┘
```

## Automations builder

```
[ Install defaults ]                                   [ + New ]
┌ Lead submitted → acknowledge & qualify        live ──┐
│ (Lead created) → AI triage → Email → Task → Notify   │
│ 34 runs · last run 2 Aug           [Pause] [Builder] │
└──────────────────────────────────────────────────────┘

Builder: ordered step cards — trigger, condition, actions with
per-action config (subject/body, task title, due-in-days),
[Add action step] · [Test run] · [Save].
```

## Client portal (mobile first)

```
┌ Your immigration file ───────────────┐
│ EXPRESS ENTRY · EE-2025-0042         │
│ Documents we still need:             │
│  • IELTS results        due 6 days   │
│  • Employment letters   when you can │
├──────────────────────────────────────┤
│ [category ▾]  [ Choose file ]        │
│ uploaded: passport.pdf   2 Aug       │
├ Messages ────────────────────────────┤
│ team: please upload your IELTS…      │
│ [ write a message ]  [ Send ]        │
└──────────────────────────────────────┘
```

## Retainer signing (public link)

```
┌ Retainer agreement — Maple Immigration Law ──┐
│ scrollable agreement text                    │
│ Full legal name [                    ]       │
│ ☐ I consent to signing electronically        │
│ [        Sign retainer        ]              │
└──────────────────────────────────────────────┘
```
