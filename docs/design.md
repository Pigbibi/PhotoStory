# Design

Purpose: the owner reviews each drafted photo post and approves it before publishing.

Idea: every draft is a postcard. The photo is on one side, the message and hashtags on the other. The postmark is dashed until the draft is approved, then solid.

Requirements: 13 interface languages including right-to-left Arabic, light and dark themes, `public/favicon.svg`.

Tokens: the custom properties at the top of `src/style.css`.

Layout: one postcard with the draft stack below. On phones the photo comes first and the approve button stays at the bottom edge.

Status: pending uses a dashed postmark and the "Approve" button; approved uses a solid postmark and the "Draft approved" label. Review concerns use a dashed outline and text.

Avoid: translated text inside the postmark, because its length varies, so only the product name appears there; a three-column admin layout, because the photo and message are the product.
