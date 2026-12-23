# Make the promise visible

A user should be able to answer “Can this meal still arrive before class?” without reading a paragraph. Use large numbers for time and price, short facts for restrictions and a clear next action. The illustrated food in the hero is decorative. The menu underneath must always come from tools.

## Five looks, one catalogue

| Theme | Hero and motion | Typography and arrangement |
|---|---|---|
| Midnight Masala | Biryani rotates over a plum field with floating spices | DM Sans and Fraunces, left headline, compact kitchen grid |
| Cherry Pop | A sundae rocks among sprinkles on a pink counter | Nunito and Caveat, reversed hero, rounded two-column cards on wide screens |
| Jade Garden | A salad bowl turns under an arch of leaves | Jost and Lora, framed hero and images above kitchen names on wide screens |
| Wok Express | A noodle bowl lifts in a blue and lime scene | Space Grotesk and Barlow Condensed, italic display text, angular cards and speed lines |
| Saffron Press | A dosa plate turns inside a saffron rosette | Playfair Display and Fraunces, centred text on the right, wide menu entries |

The palette button changes the root data-theme and stores twiggy-theme locally. The same in-memory filters, live responses and budget apply across looks. A theme is never used for eligibility or ranking. Fonts and their licences are in web/public/fonts.

- Scroll advances through pre-rendered Blender angles and moves the decorative scooter. The original sequence in assets/feast has 49 frames. The other four in assets/stage have 25 each. Only the active scene requests a sequence. Phones sample alternate angles. With data saving enabled fewer angles are loaded. Missing frames fall back to the nearest available angle or a still poster.
- Cards share pointer tracking in interactions.ts. Fine mouse input controls tilt and highlights. Touch uses direct taps. Pausing suppresses motion. The operating system's reduced-motion setting defaults to paused.
- A kitchen features its first live matching dish. Opening the kitchen requests its full menu using the existing token and selects that dish by ID. Dish cards pass their own IDs. The four stat buttons select kitchens, matching dishes, lowest price and fastest delivery. The small marks show per-kitchen rating, dish count, minimum price or minimum ETA in kitchen rating order. Each chart scales within its own range.
- Kitchen.tsx derives the illustration filename from the base name. Regular, large, special and combo labels share an image. This affects only presentation. All 3,000 seed rows map to 46 pairs of thumbnail and large image files. A new unrecognised item shows an unavailable label. To extend the gallery, supply matching WebP files in assets/food and assets/thumb and check foodUrl.
- Hover magnifies the image to 135% and follows your pointer. Touch or click toggles 200%. Zoom controls, drag on touch, a separate enlarged view and row selection let people inspect dishes without losing the kitchen. The full list keeps restrictions visible. Since the images are illustrative, never use them to identify allergens.
- The ETA ring splits a single dish's total time into preparation and travel. Both are taken from the server result, with travel derived as ETA less preparation. Price and duration always describe the same dish. Never infer that the cheapest dish is also the fastest.
- Use the seed to check Bengaluru, vegetarian, no peanut, ₹299 maximum, 30 minutes and spicy 4+. You should see four dishes. Change to ₹271 to see zero. Never put these counts into UI code.

## How to extend the experience
1. Home. Once the model is connected, the hero can say “Lunch before class, within budget.” Put a natural-language request field and “Ask Genie” first, retain a secondary menu link. A suggested prompt must submit real text. Returning customers can resume a cart.
2. Genie. Use a conversation with a compact verified facts strip. Let people edit city, budget, dietary restrictions and deadline. Keep real tool events expandable. A cart panel on desktop becomes a bottom sheet on phones.
3. Decision. Two adjacent receipts show original and proposal. Keep identical items visually still, accent only the changed dish. Animate a deadline marker and show the change in rating and portion. The ₹46 saving must be calculated from both server quotes. Do not imply that a saving always exists.
4. Checkout. Keep all important numbers still during confirmation. Use distinct edit, decline and place actions. Surface a new confirmation after any edit. Avoid motion or colour that pressures a purchase.
5. Tracking. Show one current status, event timestamps and a cancel action only while eligible. On reload fetch authoritative history. Avoid moving map pins without real location data.
6. Profile. Multiple exclusions, address, dietary preferences, default budget, memory control and deletion. Separate one-off preferences from saved restrictions.
7. Verify the same flows with keyboard, screen-reader labels, reduced motion, a narrow phone and a slow or interrupted connection. Aim for large tap targets and useful focus restoration.

## Recreating the artwork

The downloadable archive includes an optional art-source folder next to the project. The editable Blender scene contains keyframed camera and bowl motion. The original .blend contains the biryani. Use scene.py, studio.py and kitchen.py inside Blender to regenerate the other scenes and dish illustrations. See art-source/README.txt in the full archive for commands. The website uses only optimized WebP renders. To change the artwork, regenerate the files, keep their dimensions consistent and rebuild with npm run build. Use the automated scroll, motion and failure tests after any change.
