# The Parlor table

The four dots stand for seats around one table. The guest who just joined is red. Keep half a dot of clear space on each side. The wordmark uses lowercase Instrument Serif. Use the matching SVG in downloads and the same mark on the invitation, masthead, site icon and sharing image.

## Changing the look

The [Four Seats kit](https://parlor.mistystep.io/design/) shows the current direction. Compare the [tokens](../../apps/site/src/styles/tokens.css), [specimens](../../apps/site/src/pages/design.astro) and the original five covers in `overmind look thing-06havd9edslivitf`. Open the [Marmalade](https://marmalade.mistystep.io/) favorite `overmind look ref-cloudflare` alongside the ticket. Borrow the way one solid, high-contrast action stands out over a fine dotted field. Here the play button gets the vermilion and the dots stay behind the invitation.

When replacing this direction, update the kit and tokens together. Keep the [product boundaries](../product.md), [site journeys](../site.md), URLs, game art, keyboard paths, motion preferences and legibility guarantees intact. Switch Gather, Play and Again with a thumb resting on one spot. Both the page and the controls should stay put as the guest changes seats.

## Manaburn

The kit in [apps/site/public/manaburn](../../apps/site/public/manaburn) is pinned to its upstream revision. Use canvas behind the invitation and surface for the page of a handbook. Use the kit's Ink, Muted and Accent Text roles in both appearances. Preserve the high contrast between ink and paper on primary actions. Keep fixed colors for physical objects such as the back cards and printed mark samples. The appearance control starts with the system, cycles through light and dark and remembers a choice across pages. The organic field stays local to the invitation and responds to the pointer.

Use Instrument Serif at weight 400 for the title and section headings. One italic phrase picks up the vermilion seat. Use IBM Plex Sans for prose and controls. Set metadata and codes in IBM Plex Mono. Self-host the full set needed for the site. Use Manaburn’s pill actions, tab controls and accordion on the homepage. Keep main actions large enough for a thumb. Every standalone link and control is at least 44px; links inside running text keep their line height.

## Journeys

The opening pairs the toolkit’s purpose with a cinema ticket. The four seats come to life on its printed poster. Keep the perforation, vermilion play button and running time together as one large target. Download the 36-second film only on request. Choose the portrait edit for tall phones and keep the chosen cut as the viewer rotates. Play the film directly in the ticket with native controls, a descriptive transcript and a return to the poster. Keep the page scrollable and its actions usable throughout playback. Keep both ways into Parlor, playing and building, available without watching.

The interactive invitation lives with the question about a late friend. Gather deals a code from Parlor's alphabet. Play freezes the lineup and shows a late guest waiting. Again seats that guest. Keep every state accessible to a keyboard and reduced-motion users, including the status announcement on a deal.

A player can jump straight to the shelf. Give each game its own illustrated box. Pair Frantic’s torn gig flyer and screaming black cat, Tripwire’s comic shout, Poppycock’s dealer, Linejam’s pixel valley and Chrondle’s archive with a short pitch and player count. Keep the whole cover playable with a separate, named source link. A little movement on hover or keyboard focus should suggest the game. Keep all information and actions available at rest, with touch and with reduced motion. Use fixed print colors on both themes. Do not promise a shared login or a portable room. The Poppycock sample teaches bluffing through selection, reveal and replay. Make it clear that it is a sample.

A maker can run First Tap, read the installation steps, inspect the API or search the guides. Maintain headings, anchors, copy actions, plain-text documents, code tabs, release history and keyboard search. Keep the printed wordmark guide and theme specimens aligned with what ships.

## The developer handbook

A reader arriving from the game shelf should recognize the same paper, vermilion ink and printed game pieces. Use the current Manaburn display, badge, pill, input and card primitives. Let illustrations distinguish the three starting paths. Keep the long guides quiet, with strong headings, legible tables and room to read source code.

Give the handbook a persistent index and a live outline. On a phone, fold them into one compact row. A section link should land below the sticky controls. Search should take a developer to the matching section, including for an API symbol. Put language, wrapping and copy controls above each snippet. Copy the original source regardless of wrapping. Preserve the complete Markdown for readers and agents.

## Reading sizes

At large widths the film sits beside the headline and the invitation fans out beside its explanation. Stack each pair on phones, keep all five games on one shelf at desktop width, wrap to three over two on tablets and stack it on small phones, and keep navigation accessible through the menu. Use a narrow measure for prose. Test at 320px, 390px and desktop with both color schemes, live system changes, explicit theme changes and reduced motion.

## Contrast and phones

Light text holds 4.5:1 on paper, tinted chips and code cards: links use a deeper vermilion than the kit's, and code uses GitHub's high-contrast theme on a paler card. Text diagrams are one narrow column, at most 26 characters wide, so they fit a 320px phone without wrapping. Local addresses are shown as code to type, never as links.
