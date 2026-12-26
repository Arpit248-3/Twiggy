# UI string inventory (Phase B work list)

Snapshot of every user-visible client string, its key, and where it is in the source.
Line numbers are a snapshot (2026-12-26); the files are being edited, so search for the English text if a line has moved.

How to apply a row: replace the literal with `t("<key>", "<English>")` (`const t = useT()` at the top of the component), passing `{placeholders}` as the third argument.
Outside components (module constants, promise callbacks) use `tr(key, fallback, vars)`, or keep the constant and translate where it is rendered.
Text with inline markup uses `useTNode()`. Rows marked **LOGIC** or **SPOKEN** need the note read first.

Keys: 1029 · rows: 1882

## (shared)

| Key | English | Where | Note |
|---|---|---|---|
| `common.close` | Close |  | shared |
| `common.cancel` | Cancel |  | shared |
| `common.clear` | Clear |  | shared |
| `common.remove` | Remove |  | shared |
| `common.done` | Done |  | shared |
| `common.send` | Send |  | shared |
| `common.stop` | Stop |  | shared |
| `common.undo` | Undo |  | shared |
| `common.hide` | Hide |  | shared |
| `common.reload` | Reload |  | shared |
| `common.not_now` | Not now |  | shared |
| `common.loading` | Loading |  | shared |
| `common.updating` | Updating… |  | shared |
| `common.searching` | Searching… |  | shared |
| `common.none` | none |  | shared |
| `common.eta` | ETA |  | shared |
| `common.kitchen` | Kitchen |  | shared |
| `common.lat` | Lat |  | shared |
| `common.lng` | Lng |  | shared |
| `common.spice_level` | Spice {n}/5 |  | shared |
| `unit.min` | {n} min |  | shared; minutes |
| `unit.km` | {n} km |  | shared |
| `diet.veg` | Vegetarian |  | also usable for raw diet ids from /api/options: t("diet."+id, id) |
| `diet.nonveg` | All diets |  |  |
| `diet.eggetarian` | Veg + eggs |  |  |
| `diet.jain` | Jain |  |  |
| `allergen.soy` | soy |  | catalogue allergen ids: t("allergen."+id, id.replaceAll("_"," ")) |
| `allergen.peanut` | peanut |  |  |
| `allergen.tree_nut` | tree nut |  |  |
| `allergen.gluten` | gluten |  |  |
| `allergen.dairy` | dairy |  |  |
| `allergen.egg` | egg |  |  |
| `allergen.shellfish` | shellfish |  |  |
| `panel.genie` | Genie |  | drawer title only. shop.panel VALUES stay English (state ids): t("panel."+slug, panel) |
| `panel.cart` | Cart |  |  |
| `panel.orders` | Orders |  |  |
| `panel.profile` | Profile |  |  |
| `panel.sign_in` | Sign in |  |  |
| `panel.create_account` | Create account |  |  |
| `pay.upi` | UPI |  | PAYMENT_MODES labels: t("pay."+id, label) |
| `pay.card` | Card |  |  |
| `pay.wallet` | Wallet |  |  |
| `pay.cod` | Cash on delivery |  |  |
| `rel.friend` | Friend |  | relationship label only; the VALUE sent to the server stays English |
| `rel.family` | Family |  |  |
| `rel.colleague` | Colleague |  |  |
| `rel.partner` | Partner |  |  |
| `rel.other` | Other |  |  |
| `lang.label` | Language |  | LanguageSwitch.tsx (already applied) |
| `lang.switch_aria` | Language: {name}. Change language |  | LanguageSwitch.tsx (already applied) |
| `lang.menu_aria` | Choose language |  | LanguageSwitch.tsx (already applied) |

## main.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `error.request_failed` | Request failed | main.tsx:99 |  |
| `diet.veg` | Vegetarian | main.tsx:103 | dietNames map: render with t("diet."+id, dietNames[id]) |
| `diet.nonveg` | All diets | main.tsx:104 |  |
| `diet.eggetarian` | Veg + eggs | main.tsx:105 |  |
| `diet.jain` | Jain | main.tsx:106 |  |
| `explore.mode.kitchens` | Open kitchens | main.tsx:110 | modes[] is module-level: translate at render by index |
| `explore.mode.dishes` | Matching dishes | main.tsx:111 |  |
| `explore.mode.price` | Lowest price | main.tsx:112 |  |
| `explore.mode.eta` | Quickest ETA | main.tsx:113 |  |
| `explore.view.kitchens` | Kitchens by rating | main.tsx:116 | views[] is module-level: translate at render by index |
| `explore.view.dishes` | Dishes by rating | main.tsx:117 |  |
| `explore.view.price` | Cheapest first | main.tsx:118 |  |
| `explore.view.eta` | Fastest first | main.tsx:119 |  |
| `explore.eta_title` | Estimated delivery · preparation plus travel | main.tsx:132 |  |
| `unit.min` | {n} min | main.tsx:? |  |
| `common.eta` | ETA | main.tsx:? |  |
| `unit.min` | {n} min | main.tsx:? |  |
| `explore.unit.rating` | kitchen rating | main.tsx:187 |  |
| `explore.unit.dishes` | matching dishes | main.tsx:188 |  |
| `explore.unit.price` | lowest price in rupees | main.tsx:189 |  |
| `explore.unit.eta` | quickest delivery in minutes | main.tsx:190 |  |
| `explore.suggested` | Suggested now · {name} · {reason} | main.tsx:219 | {reason} is server text |
| `explore.summary_aria` | Live search summary | main.tsx:220 |  |
| `explore.sub.live` | in {city} · live | main.tsx:? |  |
| `explore.your_city` | your city | main.tsx:228 |  |
| `explore.sub.rules` | filtered by your rules | main.tsx:229 |  |
| `explore.sub.price` | lowest single-dish fit | main.tsx:230 |  |
| `explore.sub.eta` | fastest to your pin | main.tsx:231 |  |
| `explore.bars_title` | Per kitchen, in rating order · {unit} | main.tsx:269 |  |
| `explore.hint.kitchen` | Select a kitchen to see its full menu | main.tsx:297 |  |
| `explore.hint.eta` | Delivery time includes preparation and travel | main.tsx:298 |  |
| `explore.empty.title` | No dishes match these filters | main.tsx:305 |  |
| `explore.empty.body` | Try another price, delivery time or search. Your diet and allergen choices will stay in place. | main.tsx:307 |  |
| `explore.empty.reset` | Clear search, spice & time | main.tsx:311 |  |
| `explore.empty.edit_price` | Edit price limit | main.tsx:323 |  |
| `unit.km` | {n} km | main.tsx:? |  |
| `explore.matching_one` | {n} matching dish | main.tsx:? | pick _one when n === 1 |
| `explore.matching_other` | {n} matching dishes | main.tsx:? |  |
| `unit.km` | {n} km | main.tsx:? |  |
| `explore.prep` | Prep {n}m | main.tsx:? |  |
| `explore.travel` | Travel {n}m | main.tsx:? |  |
| `explore.from_price` | From ₹{price} | main.tsx:? |  |
| `kitchen.full_menu` | Full menu | main.tsx:? |  |
| `explore.view_on_map` | View on Map | main.tsx:402 |  |
| `explore.show_more_dishes` | Show more dishes | main.tsx:? |  |
| `explore.show_more_kitchens` | Show more kitchens | main.tsx:? |  |
| `error.menu_unavailable` | The menu is unavailable. | main.tsx:484 | non-hook context: use tr() |
| `error.preview_start` | Could not start a fresh preview. | main.tsx:502 | non-hook context: use tr() |
| `error.menu_read` | Could not read the latest menu. Your session may have expired. | main.tsx:528 |  |
| `error.taste_feedback` | Could not save your taste feedback. | main.tsx:589 |  |
| `kitchen.reading_menu` | Reading the full menu… | main.tsx:593 |  |
| `error.menu_retry` | Menu unavailable. Close and retry, or refresh your session. | main.tsx:609 |  |
| `explore.title_lead` | On the | main.tsx:? | heading is lead + <em>em</em>; or use useTNode with explore.title |
| `explore.title_em` | menu | main.tsx:? |  |
| `common.loading` | Loading | main.tsx:? |  |
| `explore.sample_catalogue` | Sample catalogue | main.tsx:? |  |
| `fence.aria_explore` | Active area filter in Explore | main.tsx:648 |  |
| `fence.near` | Near | main.tsx:? |  |
| `fence.area` | Area | main.tsx:? |  |
| `unit.km` | {n} km | main.tsx:? |  |
| `fence.radius_aria_explore` | Explore radius options | main.tsx:654 |  |
| `unit.km` | {n} km | main.tsx:? |  |
| `fence.clear_aria_explore` | Clear Explore area fence | main.tsx:670 |  |
| `common.clear` | Clear | main.tsx:? |  |
| `filter.search_placeholder` | Dish, cuisine or kitchen | main.tsx:683 |  |
| `filter.search_aria` | Search menus | main.tsx:685 |  |
| `filter.diet` | Diet | main.tsx:? |  |
| `filter.exclude_allergen` | Exclude allergen | main.tsx:705 |  |
| `filter.no_exclusions` | No exclusions | main.tsx:717 |  |
| `filter.allergens` | Allergens | main.tsx:? |  |
| `filter.no_allergen` | No {allergen} | main.tsx:? | {allergen} = t("allergen."+id, …) |
| `filter.up_to` | Up to ₹ | main.tsx:729 |  |
| `filter.max_price_aria` | Maximum price | main.tsx:732 |  |
| `filter.max_eta` | Maximum ETA | main.tsx:746 |  |
| `filter.any_eta` | Any ETA | main.tsx:750 |  |
| `filter.eta_under` | ≤ {n} min | main.tsx:? | local variable named t here: rename it before adding useT |
| `filter.spicy` | Spicy {n}+ | main.tsx:? |  |
| `corridor.toggle` | On My Way | main.tsx:776 |  |
| `explore.view_aria` | Kitchen view | main.tsx:781 |  |
| `explore.view_list` | List | main.tsx:? |  |
| `explore.view_map` | City Map | main.tsx:783 |  |
| `explore.distance_from` | Distance from | main.tsx:? |  |
| `explore.distance_from` | Distance from | main.tsx:? |  |
| `explore.my_location` | My Location / Home | main.tsx:787 |  |
| `explore.comparison_only` | Comparison only. Checkout uses your delivery pin. | main.tsx:791 |  |
| `common.kitchen` | Kitchen | main.tsx:? |  |
| `common.reload` | Reload | main.tsx:? |  |
| `explore.checking_menu` | Checking the current menu… | main.tsx:841 |  |
| `footer.note` | Dish prices in rupees · ETA uses your saved pin or a guest demo pin · Illustrations represent dish types and may differ from actual portions. Allergen labels come from the sample data. Kitchen cross-contact is unknown. | main.tsx:848 |  |
| `kitchen.details_aria` | Menu details | main.tsx:855 |  |
| `kitchen.menu` | Menu | main.tsx:? |  |
| `about.title` | How it works | main.tsx:? |  |
| `common.close` | Close | main.tsx:? |  |

## Hero.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `nav.home_aria` | Twiggy Genie home | Hero.tsx:78 |  |
| `nav.main_aria` | Main | Hero.tsx:? |  |
| `nav.home` | Home | Hero.tsx:86 |  |
| `nav.explore` | Explore | Hero.tsx:89, Hero.tsx:365 |  |
| `nav.how` | How it works | Hero.tsx:? |  |
| `nav.city` | City | Hero.tsx:? |  |
| `motion.enable` | Enable motion | Hero.tsx:? | also the title= on the next line |
| `motion.pause` | Pause motion | Hero.tsx:? |  |
| `hero.scene_aria` | Discover Twiggy Genie | Hero.tsx:288 |  |
| `hero.ask_placeholder` | Ask Genie for meals, budget, diet or deadline… | Hero.tsx:335 |  |
| `hero.ask_aria` | Hero Ask Genie prompt | Hero.tsx:336 |  |
| `hero.mic_stop_aria` | Stop voice prompt | Hero.tsx:341 |  |
| `hero.mic_aria` | Voice prompt | Hero.tsx:? |  |
| `hero.mic_stop_title` | Stop recording | Hero.tsx:344 |  |
| `hero.mic_title` | Speak to Genie | Hero.tsx:344 |  |
| `genie.ask` | Ask Genie | Hero.tsx:? |  |
| `hero.listening` | Listening… speak your meal request | Hero.tsx:354 |  |
| `hero.explore_menus` | Explore menus | Hero.tsx:365 |  |
| `nav.how` | How it works | Hero.tsx:91, Hero.tsx:368 |  |
| `hero.see_menu` | See the menu | Hero.tsx:543 |  |
| `theme.ember.kicker` | Menu explorer | Hero.tsx:? | hero copy lives in themes.tsx styles{}: render t("theme."+theme+".kicker", identity.kicker). Other themes' kickers are theme names (not translated) |
| `theme.ember.first` | Find your | Hero.tsx:? | t("theme."+theme+".first", identity.first) |
| `theme.ember.last` | perfect bite | Hero.tsx:? | t("theme."+theme+".last", identity.last) |
| `theme.ember.tag` | Discover dishes that fit your taste, your budget and the time you have. | Hero.tsx:? | t("theme."+theme+".tag", identity.tag) |
| `theme.ember.cue` | Scroll to spin | Hero.tsx:543 | t("theme."+theme+".cue", identity.cue) |

## themes.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `theme.ember.kicker` | Menu explorer | themes.tsx:13 | source of the hero copy; rendered in Hero.tsx |
| `theme.ember.first` | Find your | themes.tsx:11 |  |
| `theme.ember.last` | perfect bite | themes.tsx:12 |  |
| `theme.ember.tag` | Discover dishes that fit your taste, your budget and the time you have. | themes.tsx:14 |  |
| `theme.ember.cue` | Scroll to spin | themes.tsx:15 |  |
| `theme.candy.first` | A little | themes.tsx:22 |  |
| `theme.candy.last` | sweet magic | themes.tsx:23 |  |
| `theme.candy.tag` | From the first bite to the last scoop, find something that fits your day. | themes.tsx:25 |  |
| `theme.candy.cue` | Scroll to swirl | themes.tsx:26 |  |
| `theme.garden.first` | Fresh finds | themes.tsx:33 |  |
| `theme.garden.last` | for you | themes.tsx:34 |  |
| `theme.garden.tag` | Start with your preferences. Explore the kitchens that fit your diet, budget and timing. | themes.tsx:36 |  |
| `theme.garden.cue` | Scroll to turn | themes.tsx:37 |  |
| `theme.wok.first` | Big flavour. | themes.tsx:44 |  |
| `theme.wok.last` | On time | themes.tsx:45 |  |
| `theme.wok.tag` | Set your budget and delivery time. Find the fastest dish that fits both. | themes.tsx:47 |  |
| `theme.wok.cue` | Scroll to toss | themes.tsx:48 |  |
| `theme.dosa.first` | A taste of | themes.tsx:55 |  |
| `theme.dosa.last` | home | themes.tsx:56 |  |
| `theme.dosa.tag` | Discover local favourites, compare prices and see how soon your meal could arrive. | themes.tsx:58 |  |
| `theme.dosa.cue` | Scroll to serve | themes.tsx:59 |  |
| `theme.change_aria` | Change theme · {name} | themes.tsx:? |  |
| `theme.change` | Change theme | themes.tsx:? |  |
| `theme.label` | Theme | themes.tsx:? |  |
| `theme.choose_aria` | Choose a theme | themes.tsx:137 |  |
| `theme.choose` | Choose your theme | themes.tsx:138 |  |

## Shop.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `pay.card` | Card | Shop.tsx:79 | PAYMENT_MODES is module-level: translate where rendered |
| `pay.wallet` | Wallet | Shop.tsx:79 |  |
| `pay.cod` | Cash on delivery | Shop.tsx:79 |  |
| `error.session_expired` | Session expired. Sign in again. | Shop.tsx:19, Shop.tsx:96 | LOGIC: code tests msg.startsWith("Session expired"). Keep the thrown text English; translate only where the message is displayed |
| `error.please_retry` | Please retry. | Shop.tsx:100 |  |
| `error.check_connection` | Check your connection and refresh. | Shop.tsx:166 |  |
| `error.profile_unavailable` | Profile unavailable. Reload to retry. | Shop.tsx:206 |  |
| `recip.ordering_for` | Ordering for: | Shop.tsx:376 |  |
| `recip.clear_to_return` | Clear {city} basket to return to {home}? | Shop.tsx:379 |  |
| `recip.clear_return` | Clear & return | Shop.tsx:380 |  |
| `recip.stay` | Stay | Shop.tsx:? |  |
| `recip.back_to_self` | Back to Self | Shop.tsx:382 |  |
| `cart.add_qty_aria` | Add quantity | Shop.tsx:391 |  |
| `cart.add` | Add to cart | Shop.tsx:394 |  |
| `cart.button` | Cart · ₹{total} | Shop.tsx:? |  |
| `dietcard.veg.title` | Vegetarian | Shop.tsx:401 | DIET_CARDS is module-level: t("dietcard."+d+".title", info.title) |
| `dietcard.veg.desc` | Pure veg kitchens & dishes | Shop.tsx:401 |  |
| `dietcard.jain.title` | Jain | Shop.tsx:402 |  |
| `dietcard.jain.desc` | Strict Jain, no onion/garlic | Shop.tsx:402 |  |
| `dietcard.eggetarian.title` | Eggetarian | Shop.tsx:403 |  |
| `dietcard.eggetarian.desc` | Veg plus egg dishes | Shop.tsx:403 |  |
| `dietcard.nonveg.title` | All diets | Shop.tsx:404 |  |
| `dietcard.nonveg.desc` | Veg, egg & non-veg items | Shop.tsx:404 |  |
| `auth.account_access` | Account access | Shop.tsx:486 |  |
| `auth.email` | Email | Shop.tsx:? |  |
| `auth.password` | Password · 10 or more characters | Shop.tsx:488 |  |
| `profile.delivery_location` | Delivery location | Shop.tsx:493 |  |
| `profile.delivery_address` | Delivery address | Shop.tsx:? |  |
| `profile.delivery_city` | Delivery city | Shop.tsx:? |  |
| `profile.delivery_city` | Delivery city | Shop.tsx:? |  |
| `profile.latitude` | Latitude | Shop.tsx:527 |  |
| `profile.longitude` | Longitude | Shop.tsx:528 |  |
| `profile.use_demo_pin` | Use {city} demo pin | Shop.tsx:? |  |
| `profile.eta_pin_note` | ETA uses your map pin coordinates cleanly. | Shop.tsx:532 |  |
| `profile.diet_limit` | Dietary preference & limit | Shop.tsx:537 |  |
| `profile.saved_diet_aria` | Saved diet | Shop.tsx:538 |  |
| `dietcard.fallback_desc` | Dietary preference | Shop.tsx:540 |  |
| `profile.basket_limit` | Basket limit ₹ | Shop.tsx:? |  |
| `profile.allergies_title` | Permanent allergies & exclusions | Shop.tsx:553 |  |
| `profile.ml_guard` | ML + Semantic Guard | Shop.tsx:554 |  |
| `profile.verified_allergens` | Verified catalogue allergens | Shop.tsx:556 |  |
| `profile.add_custom_allergy` | Add custom permanent allergy | Shop.tsx:558 |  |
| `profile.add_custom_aria` | Add custom allergen | Shop.tsx:560 |  |
| `profile.custom_placeholder` | e.g. sesame, mustard, mushroom, tamarind | Shop.tsx:561 |  |
| `profile.add_exclusion` | Add exclusion | Shop.tsx:563 |  |
| `profile.custom_list_aria` | Active custom exclusions | Shop.tsx:566 |  |
| `profile.remove_custom_aria` | Remove custom exclusion {term} | Shop.tsx:? |  |
| `profile.allergy_note` | Permanent allergies always block verified labels + 3-layer ML/vector/LLM culinary derivatives. Unlisted terms also check dish & kitchen names (cross-contact unverified). | Shop.tsx:573 |  |
| `auth.prompt_pending` | Sign in or create an account to send your prompt to Genie. | Shop.tsx:576 |  |
| `profile.save` | Save profile | Shop.tsx:577 |  |
| `panel.sign_in` | Sign in | Shop.tsx:? | submit label is the panel name: t("panel."+slug, panel) |
| `auth.sign_out` | Sign out | Shop.tsx:578 |  |
| `panel.create_account` | Create account | Shop.tsx:? |  |
| `profile.dislikes_aria` | Dietary dislikes | Shop.tsx:? |  |
| `profile.dislikes_title` | Toggleable dietary dislikes | Shop.tsx:? |  |
| `profile.dislikes_hint` | Flip ON/OFF anytime | Shop.tsx:635 |  |
| `profile.add_dislike_aria` | Add dietary dislike | Shop.tsx:638 |  |
| `profile.dislike_placeholder` | e.g. cilantro, olives, bitter gourd | Shop.tsx:639 |  |
| `profile.add_dislike` | Add dislike | Shop.tsx:640 |  |
| `profile.no_dislikes` | No saved dislikes yet. Exclude an ingredient 4 times in chat or add one above. | Shop.tsx:643 |  |
| `profile.delete_dislike_aria` | Delete dislike {term} | Shop.tsx:? |  |
| `recip.saved_aria` | Saved recipients | Shop.tsx:? |  |
| `recip.saved_title` | Saved Recipients (Friends & Family) | Shop.tsx:658 |  |
| `common.cancel` | Cancel | Shop.tsx:? |  |
| `recip.add` | Add recipient | Shop.tsx:659 |  |
| `recip.name` | Recipient name | Shop.tsx:664 |  |
| `recip.name_placeholder` | e.g. Priya | Shop.tsx:664 |  |
| `recip.nickname` | Nickname | Shop.tsx:? |  |
| `recip.landmark` | Nearby landmark | Shop.tsx:666 |  |
| `recip.relationship` | Relationship | Shop.tsx:? |  |
| `recip.relationship` | Relationship | Shop.tsx:? |  |
| `rel.friend` | Friend | Shop.tsx:? | label: t("rel."+x.toLowerCase(), x); keep value:x |
| `recip.city` | Recipient city | Shop.tsx:? |  |
| `recip.city` | Recipient city | Shop.tsx:? |  |
| `recip.optional_diet` | Optional diet | Shop.tsx:680 |  |
| `recip.optional_diet_aria` | Optional recipient diet | Shop.tsx:681 |  |
| `recip.use_my_diet` | Use my diet | Shop.tsx:682 |  |
| `profile.delivery_address` | Delivery address | Shop.tsx:? |  |
| `recip.address_placeholder` | Street / landmark | Shop.tsx:700 |  |
| `common.lat` | Lat | Shop.tsx:? |  |
| `common.lng` | Lng | Shop.tsx:? |  |
| `recip.allergens` | Recipient allergens | Shop.tsx:705 |  |
| `recip.save` | Save recipient | Shop.tsx:708 |  |
| `recip.empty_note` | Save addresses in other cities to switch delivery without overwriting your Home profile. | Shop.tsx:711 |  |
| `recip.inherited_diet` | Inherited diet | Shop.tsx:717 |  |
| `recip.no_allergens` | No {list} | Shop.tsx:? |  |
| `recip.active` | Active | Shop.tsx:? |  |
| `recip.order_for` | Order for {name} | Shop.tsx:? |  |
| `recip.delete_aria` | Delete recipient {name} | Shop.tsx:? |  |
| `cart.refresh` | Refresh basket | Shop.tsx:740 |  |
| `cart.empty` | Your basket is empty. Open a kitchen to add a dish. | Shop.tsx:743 |  |
| `cart.explore_kitchens` | Explore kitchens | Shop.tsx:745 |  |
| `cart.ask_genie_ideas` | Ask Genie for ideas | Shop.tsx:746 |  |
| `cart.budget_usage` | Budget usage · {pct}% | Shop.tsx:757 |  |
| `cart.over_limit` | Over basket limit by ₹{amount}. Adjust items or cap. | Shop.tsx:763 |  |
| `cart.unlisted_note` | Unlisted custom exclusions ({list}): checked against dish & kitchen names only; kitchen cross-contact is unverified. | Shop.tsx:767 |  |
| `cart.line_price` | ₹{price} each · {n} min prep | Shop.tsx:? |  |
| `cart.decrease_aria` | Decrease quantity | Shop.tsx:785 |  |
| `cart.increase_aria` | Increase quantity | Shop.tsx:787 |  |
| `cart.unlock` | Unlock | Shop.tsx:? |  |
| `cart.lock` | Lock | Shop.tsx:? |  |
| `common.remove` | Remove | Shop.tsx:? |  |
| `cart.replace_aria` | Replace {name} | Shop.tsx:? |  |
| `cart.swap_placeholder` | Swap with… | Shop.tsx:793 |  |
| `cart.total_eta` | ₹{total} · {n} min estimated | Shop.tsx:796 |  |
| `cart.includes_travel` | Includes {n} min travel to {city} · ₹{budget} limit | Shop.tsx:798 |  |
| `cart.clear` | Clear cart | Shop.tsx:801 |  |
| `shop.for_recipient` | For {name} · {city} | Shop.tsx:? |  |
| `shop.saved_prefs` | Saved preferences · {diet} | Shop.tsx:? | {diet} = t("diet."+id, id) |
| `shop.guest` | Guest browsing · Sign in to order | Shop.tsx:838 |  |
| `panel.profile` | Profile | Shop.tsx:? | label only; open(...) argument stays English |
| `panel.genie` | Genie | Shop.tsx:? |  |
| `panel.orders` | Orders | Shop.tsx:? |  |
| `cart.button` | Cart · ₹{total} | Shop.tsx:? |  |
| `ops.inspect` | Inspect Genie | Shop.tsx:? |  |
| `panel.genie` | Genie | Shop.tsx:? | drawer title: t("panel."+slug, panel) |
| `shop.panel_restore_aria` | Restore panel size | Shop.tsx:? |  |
| `shop.panel_maximize_aria` | Maximise panel | Shop.tsx:? |  |
| `shop.panel_restore` | Restore size | Shop.tsx:? |  |
| `shop.panel_maximize` | Maximise | Shop.tsx:? |  |
| `shop.panel_minimize_aria` | Minimise panel | Shop.tsx:? | VoiceOrb.tsx CSS still selects .drawerHead>button[aria-label="Close panel"] (already stale). If that selector is revived, key it on a class, never on a translated label |
| `shop.panel_minimize` | Minimise | Shop.tsx:? |  |
| `common.updating` | Updating… | Shop.tsx:860 |  |

## Checkout.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `review.summary` | ₹{total} · about {n} min · {city} | Checkout.tsx:? |  |
| `review.limit_no_fees` | Basket limit ₹{budget} · No fees | Checkout.tsx:65 |  |
| `order.step.placed` | Placed | Checkout.tsx:70 | ORDER_STEPS is module-level: t("order.step."+st.key.toLowerCase(), st.label) |
| `order.step.accepted` | Accepted | Checkout.tsx:71 |  |
| `order.step.preparing` | Preparing | Checkout.tsx:72 |  |
| `order.step.out_for_delivery` | On the way | Checkout.tsx:73 |  |
| `order.step.delivered` | Delivered | Checkout.tsx:74 |  |
| `order.status.placed` | placed | Checkout.tsx:? | t("order.status."+o.status.toLowerCase(), statusName(o.status)) |
| `order.status.accepted` | accepted | Checkout.tsx:? |  |
| `order.status.preparing` | preparing | Checkout.tsx:? |  |
| `order.status.out_for_delivery` | out for delivery | Checkout.tsx:? |  |
| `order.status.delivered` | delivered | Checkout.tsx:? |  |
| `order.status.cancelled` | cancelled | Checkout.tsx:? |  |
| `orders.simulated` | Simulated delivery | Checkout.tsx:? | must stay labelled as simulated in every language |
| `orders.live` | Live updates | Checkout.tsx:103 |  |
| `orders.reconnecting` | Reconnecting… | Checkout.tsx:103 |  |
| `orders.refresh` | Refresh history | Checkout.tsx:104 |  |
| `orders.none` | No recent orders. | Checkout.tsx:105 |  |
| `orders.for_recipient` | For {name} ({label}) · {city} | Checkout.tsx:? |  |
| `orders.kitchen_active` | Kitchen active | Checkout.tsx:118 |  |
| `orders.delivered_to` | Delivered to: {address} | Checkout.tsx:? | source builds label + ": " + address from three literals; replace the whole expression with t(key, "…: {address}", {address}) |
| `orders.addressed_to` | Was addressed to: {address} | Checkout.tsx:? |  |
| `orders.delivering_to` | Delivering to: {address} | Checkout.tsx:? |  |
| `orders.event` | {time} IST · {status} | Checkout.tsx:? |  |
| `orders.cancel` | Cancel simulated order | Checkout.tsx:142 |  |
| `split.open` | Split Bill & UPI QR | Checkout.tsx:145 |  |
| `usual.title` | Your usual | Checkout.tsx:162 |  |
| `usual.today` | Today ₹{total} | Checkout.tsx:163 |  |
| `usual.last_time` | Last time ₹{amount} | Checkout.tsx:170 | followed by " · " + server message or usual.rechecked |
| `usual.rechecked` | Rechecked for your current profile. | Checkout.tsx:170 |  |
| `usual.load` | Load into empty cart | Checkout.tsx:173 |  |
| `usual.none` | No remembered completed deliveries yet. | Checkout.tsx:173 |  |
| `usual.opt_in` | Opt in to suggest your last delivered meal at today's prices. | Checkout.tsx:174 |  |
| `usual.forget` | Forget usual and turn off | Checkout.tsx:176 |  |
| `usual.remember` | Remember my usual | Checkout.tsx:176 |  |
| `usual.forget_note` | Forgetting removes suggestions from earlier orders. Order history stays available. | Checkout.tsx:177 |  |
| `error.review_unavailable` | Review unavailable. Reopen this panel to try again. | Checkout.tsx:288 |  |
| `error.check_cart_retry` | Check cart and history, then try again. | Checkout.tsx:318 | LOGIC: the other branch of this ternary throws "Session expired" which is matched by startsWith; leave that one English |
| `genie.swap_notice` | Replace {original} with {replacement} · ₹{price} each? | Checkout.tsx:? |  |
| `error.stream_interrupted` | Stream interrupted. Review the saved basket before retrying. | Checkout.tsx:450 |  |
| `genie.speak.second` | Above 2000 rupees, second confirmation required. Approve or decline on screen, or say: approve high value order. | Checkout.tsx:457 | SPOKEN by TTS. The quoted voice command must stay recognisable to the voice intent parser: agree with the voice owner before applying |
| `genie.speak.swap` | Review proposed swap on screen and approve or decline, or say: approve swap. | Checkout.tsx:459 | SPOKEN by TTS (see above) |
| `genie.speak.confirm` | Approve or decline this simulated order on screen, or say yes, or confirm order. | Checkout.tsx:460 | SPOKEN by TTS (see above) |
| `genie.speak.total` | Total ₹{total}, about {n} minutes. | Checkout.tsx:? | SPOKEN by TTS |
| `genie.lang_auto` | Auto | Checkout.tsx:? |  |
| `genie.status.listening` | Listening | Checkout.tsx:? |  |
| `genie.status.searching` | Searching | Checkout.tsx:? |  |
| `genie.status.local` | Constraint filters | Checkout.tsx:? |  |
| `genie.status.ready` | Ready | Checkout.tsx:? |  |
| `voicecheck.city` | City {list} | Checkout.tsx:? |  |
| `voicecheck.diet` | Diet {list} | Checkout.tsx:? |  |
| `voicecheck.allergens` | Allergens {list} | Checkout.tsx:? |  |
| `voicecheck.budget` | Budget {list} | Checkout.tsx:? |  |
| `voicecheck.qty` | Qty {list} | Checkout.tsx:? |  |
| `cart.empty_basket` | Empty basket | Checkout.tsx:604 |  |
| `cart.button` | Cart · ₹{total} | Checkout.tsx:? |  |
| `genie.constraints` | Interpreted constraints | Checkout.tsx:? |  |
| `genie.constraints` | Interpreted constraints | Checkout.tsx:? |  |
| `common.done` | Done | Checkout.tsx:? |  |
| `genie.edit_targets` | Edit targets | Checkout.tsx:613 |  |
| `chip.city` | City · {value} | Checkout.tsx:? |  |
| `chip.diet` | Diet · {value} | Checkout.tsx:? |  |
| `chip.allergens` | Allergens · {value} | Checkout.tsx:? |  |
| `common.none` | none | Checkout.tsx:? |  |
| `chip.ml_semantic` | ML+Semantic | Checkout.tsx:620 | technical tag; same in every language |
| `chip.budget` | Budget · ₹{value} | Checkout.tsx:? |  |
| `chip.spice` | Spice · {value} | Checkout.tsx:? |  |
| `chip.deadline` | Deadline · {value} | Checkout.tsx:? |  |
| `chip.deadline_expired` | Expired {time} IST | Checkout.tsx:? |  |
| `chip.time_ist` | {time} IST | Checkout.tsx:? |  |
| `unit.min` | {n} min | Checkout.tsx:? |  |
| `chip.any_time` | Any time | Checkout.tsx:625 |  |
| `chip.clear_expired` | Clear expired deadline | Checkout.tsx:628 |  |
| `chip.language` | Language · {value} | Checkout.tsx:? |  |
| `chip.outlet` | Outlet · {name} | Checkout.tsx:? |  |
| `fence.aria` | Active area filter | Checkout.tsx:? |  |
| `fence.near` | Near | Checkout.tsx:? |  |
| `fence.area` | Area | Checkout.tsx:? |  |
| `fence.radius_aria` | Radius options | Checkout.tsx:? |  |
| `unit.km` | {n} km | Checkout.tsx:? |  |
| `fence.toggle_map_aria` | Toggle area fence map preview | Checkout.tsx:648 |  |
| `fence.hide_map` | Hide map | Checkout.tsx:649 |  |
| `fence.map` | Map | Checkout.tsx:? |  |
| `fence.clear_aria` | Clear area fence | Checkout.tsx:? |  |
| `fence.pinned_area` | Pinned Area | Checkout.tsx:670 |  |
| `profile.dislikes_title` | Toggleable dietary dislikes | Checkout.tsx:? |  |
| `genie.dislikes` | Dislikes: | Checkout.tsx:680 |  |
| `genie.custom_note` | Custom exclusions ({list}) check dish & store names only — catalogue verifies the 7 core allergens; cross-contact is unverified. | Checkout.tsx:? |  |
| `targets.session_budget` | Session budget ₹ | Checkout.tsx:705 |  |
| `targets.minutes` | Target minutes | Checkout.tsx:706 |  |
| `targets.deliver_by` | Deliver by · IST | Checkout.tsx:709 |  |
| `targets.stricter_diet` | Stricter diet | Checkout.tsx:? |  |
| `targets.stricter_diet` | Stricter diet | Checkout.tsx:? |  |
| `targets.profile_diet` | Profile ({diet}) | Checkout.tsx:? |  |
| `targets.session_allergens` | Additional session allergens | Checkout.tsx:717 |  |
| `targets.save` | Save constraints | Checkout.tsx:727 |  |
| `targets.clear` | Clear targets | Checkout.tsx:731 |  |
| `targets.city_profile` | City / Profile | Checkout.tsx:732 |  |
| `genie.intro` | Ask naturally in English, Hinglish, or Indian scripts — set budgets, allergies, custom exclusions, or deadlines anytime. | Checkout.tsx:738 |  |
| `genie.starter_show_me` | Show me {cuisine} | Checkout.tsx:740 | LOGIC: the same string is SENT to Genie as the user's message. Translate the visible label only unless the agent owner confirms prompts may be sent in the UI language |
| `corridor.toggle` | On My Way | Checkout.tsx:? |  |
| `genie.you` | You | Checkout.tsx:? |  |
| `outlet.aria` | Multi-branch outlet disambiguation | Checkout.tsx:781 |  |
| `outlet.which` | Which {brand} outlet? | Checkout.tsx:? |  |
| `outlet.count` | {n} matching outlets in {city} | Checkout.tsx:785 |  |
| `outlet.all_miss` | All miss by +{n}m | Checkout.tsx:? |  |
| `outlet.target` | Target ≤ {n}m | Checkout.tsx:? |  |
| `outlet.detail` | {locality} · {km} km away · ~{eta} min · ★ {rating} · {n} eligible | Checkout.tsx:796 |  |
| `outlet.use` | Use this outlet | Checkout.tsx:808 |  |
| `locality.aria` | Wrong locality guard | Checkout.tsx:813 |  |
| `locality.is_in` | {shop} is in {locality} | Checkout.tsx:? |  |
| `locality.not_found` | "{query}" not found in {locality} | Checkout.tsx:? |  |
| `locality.requested` | Requested: {locality} | Checkout.tsx:? |  |
| `locality.distance` | {km} km from {locality} · ~{eta} min delivery | Checkout.tsx:819 |  |
| `locality.fence_notice` | Area-Fence active: eligible spots inside {label}. | Checkout.tsx:? |  |
| `locality.eligible_inside` | Eligible spots inside {locality}: | Checkout.tsx:? |  |
| `genie.local_mode` | Local filter mode active — Genie updates targets & checks verified catalogue matches; connect a model key for open-ended chat. | Checkout.tsx:858 |  |
| `rescue.aria` | Voice disambiguation rescue | Checkout.tsx:860 |  |
| `rescue.heard` | Voice heard “{heard}” · Did you mean? | Checkout.tsx:862 |  |
| `rescue.try` | Try {n}/2 | Checkout.tsx:? |  |
| `rescue.yes_use` | Yes, use {name} | Checkout.tsx:? |  |
| `rescue.pick_on_map` | Pick on Map | Checkout.tsx:882 |  |
| `rescue.type_instead` | Type instead | Checkout.tsx:889 |  |
| `rescue.ambiguous` | Voice stayed ambiguous after 2 tries — tap a match above or type directly below. (Awaaz clear nahi aayi — neeche type karein.) | Checkout.tsx:892 |  |
| `fence.map_pin` | Map Pin | Checkout.tsx:907 |  |
| `fence.pin_applied` | Map pin applied as Area-Fence (2.5 km). | Checkout.tsx:908 |  |
| `lang.label` | Language | Checkout.tsx:? |  |
| `lang.label` | Language | Checkout.tsx:? |  |
| `genie.lang_auto_full` | Auto (English / Hinglish / Indic script) | Checkout.tsx:916 |  |
| `genie.mic_stop_aria` | Stop voice input | Checkout.tsx:922 |  |
| `genie.mic_start_aria` | Start voice input | Checkout.tsx:922 |  |
| `genie.stop_listening` | Stop listening | Checkout.tsx:925 |  |
| `genie.voice_input` | Voice input | Checkout.tsx:? |  |
| `genie.unmute_voice` | Unmute voice | Checkout.tsx:928 |  |
| `genie.mute_voice` | Mute voice | Checkout.tsx:? |  |
| `genie.stop_speaking` | Stop speaking | Checkout.tsx:930 |  |
| `genie.recording` | Recording… | Checkout.tsx:931 |  |
| `genie.ask` | Ask Genie | Checkout.tsx:? |  |
| `genie.placeholder` | What would you like to eat? | Checkout.tsx:933 |  |
| `correction.aria` | Voice transcript suggestions | Checkout.tsx:934 |  |
| `correction.did_you_mean` | Did you mean {canonical} instead of “{raw}”? | Checkout.tsx:? | has an inline <b>: render with useTNode |
| `correction.use` | Use {canonical} | Checkout.tsx:? |  |
| `correction.keep` | Keep “{raw}” | Checkout.tsx:? |  |
| `genie.voice_check` | Voice check: {summary} | Checkout.tsx:949 |  |
| `genie.bhashini_active` | Bhashini Indic translation active. | Checkout.tsx:? | source has a trailing space: keep it in the JSX, not in the table |
| `genie.privacy_note` | Keep addresses and payment details out of chat. | Checkout.tsx:952 |  |
| `common.send` | Send | Checkout.tsx:? |  |
| `common.stop` | Stop | Checkout.tsx:? |  |
| `genie.steps_doing` | What Genie is doing | Checkout.tsx:? |  |
| `genie.steps_did` | What Genie did | Checkout.tsx:? |  |
| `genie.steps_did_one` | What Genie did · {n} step | Checkout.tsx:? | plural built with a ternary in source; choose _one / _many on n===1 |
| `genie.steps_did_many` | What Genie did · {n} steps | Checkout.tsx:? |  |
| `genie.steps_note` | Each step is a real tool call on the server. The model proposes; the server checks every rule. | Checkout.tsx:963 |  |
| `genie.step.thinking` | Understanding your request | Checkout.tsx:305 | set inside send(): use tr(); the label is stored in state, so it keeps the language it was created in |
| `genie.step.view_cart` | Read your cart and limits | Checkout.tsx:25 | STEP_LABEL is module-level: stepLabel(name) should become t("genie.step."+name, STEP_LABEL[name]\|\|name.replace(/_/g," ")). The <code> beside it keeps the raw tool name |
| `genie.step.search_restaurants` | Searched open kitchens for eligible dishes | Checkout.tsx:25 |  |
| `genie.step.get_menu` | Read a kitchen's menu | Checkout.tsx:26 |  |
| `genie.step.add_to_cart` | Added to your cart | Checkout.tsx:26 |  |
| `genie.step.edit_cart` | Updated your cart or this order's limits | Checkout.tsx:26 |  |
| `genie.step.preview_order` | Prepared the order review | Checkout.tsx:27 |  |
| `genie.step.place_order` | Placed the order after your approval | Checkout.tsx:27 |  |
| `genie.step.decline_order` | Closed the earlier review | Checkout.tsx:27 |  |
| `genie.step.meal_options` | Built combos that fit your budget | Checkout.tsx:28 |  |
| `genie.step.squad_options` | Planned a shared order for the group | Checkout.tsx:28 |  |
| `genie.step.what_if` | Checked nearby alternatives | Checkout.tsx:28 |  |
| `genie.step.deadline_plan` | Checked the arrival deadline | Checkout.tsx:29 |  |
| `genie.step.accept_swap` | Applied the swap you approved | Checkout.tsx:29 |  |
| `genie.step.track_order` | Checked the order status | Checkout.tsx:29 |  |
| `genie.step.cancel_order` | Cancelled the order | Checkout.tsx:30 |  |
| `genie.step.parse_squad` | Read the group's preferences | Checkout.tsx:30 |  |
| `genie.step.load_proposal` | Loaded the chosen option | Checkout.tsx:30 |  |
| `genie.step.taste_feedback` | Saved your taste feedback | Checkout.tsx:30 |  |
| `genie.speak.payment` | Payment is simulated: {mode}. Say UPI, card, wallet or cash to change it. | Checkout.tsx:? | SPOKEN by TTS; source has a leading space: keep it in code. The words UPI/card/wallet/cash are voice commands and must stay recognisable |
| `chats.button` | Chats | Checkout.tsx:? |  |
| `chats.new` | New chat | Checkout.tsx:? | also the fallback title of an untitled chat (c.title\|\|"New chat", twice) |
| `chats.delete_this` | Delete this chat | Checkout.tsx:? |  |
| `chats.delete_confirm` | Delete this chat? Your cart and orders are kept. | Checkout.tsx:747, Checkout.tsx:755 | window.confirm, used twice |
| `chats.aria` | Your chats | Checkout.tsx:749 |  |
| `chats.empty` | No saved chats yet. | Checkout.tsx:750 |  |
| `chats.delete_aria` | Delete chat: {title} | Checkout.tsx:? |  |
| `chats.count_one` | {n} message | Checkout.tsx:? | the date after it stays toLocaleString("en-IN") |
| `chats.count_many` | {n} messages | Checkout.tsx:? |  |
| `workflow.cross_city` | Empty your {from} basket and deliver in {to}? | Checkout.tsx:? | city names come from the server: not translated |
| `workflow.change_diet` | Change diet from {from} to {to} | Checkout.tsx:? | SAFETY: diet ids come from the server; show them through t("diet."+id) only, never reword. Parts are joined with " · " and a trailing "?" |
| `workflow.raise_budget` | Raise saved budget from ₹{from} to ₹{to} | Checkout.tsx:? |  |
| `workflow.remove_allergies` | Remove {items} from allergies | Checkout.tsx:? | SAFETY: allergen ids; show through t("allergen."+id) |
| `workflow.nothing_changed` | Nothing has changed yet. This loosens a safeguard, so Genie waits for your yes. | Checkout.tsx:973 |  |
| `workflow.yes_change` | Yes, change it | Checkout.tsx:? | LOGIC: label only. send("message","Yes",…) stays English |
| `workflow.no_keep` | No, keep it | Checkout.tsx:? | LOGIC: label only. send("message","No",…) stays English |
| `pay.legend` | Payment mode · simulated, no money moves | Checkout.tsx:1119 |  |
| `orders.payment` | Payment: {mode} · simulated, nothing was charged | Checkout.tsx:121 | mode is t("pay."+id) |
| `workflow.aria` | Pending workflow | Checkout.tsx:966 |  |
| `workflow.remove_q` | Remove {list} from permanent exclusions? | Checkout.tsx:979 |  |
| `workflow.stay_excluded` | These stay excluded until you confirm. | Checkout.tsx:980 |  |
| `workflow.confirm_removal` | Confirm Allergy Removal | Checkout.tsx:? | LOGIC: label only. The send("message","Confirm Allergy Removal",…) argument stays English |
| `workflow.recipients_ready` | {done} of {total} recipients ready | Checkout.tsx:? |  |
| `workflow.review_details` | Review details | Checkout.tsx:983 |  |
| `workflow.check` | Check {fields} | Checkout.tsx:? |  |
| `workflow.nickname_for` | Nickname for {name} | Checkout.tsx:? |  |
| `workflow.save_nickname` | Save Nickname | Checkout.tsx:? | LOGIC: label only; sent text stays English |
| `workflow.confirm_autofix` | Confirm Auto-Fix | Checkout.tsx:? | LOGIC: label only; sent text stays English |
| `workflow.proceed_one` | Proceed with {n} Friend | Checkout.tsx:? | pick _one when n === 1 |
| `workflow.proceed_other` | Proceed with {n} Friends | Checkout.tsx:? |  |
| `workflow.add_remaining` | Add Remaining | Checkout.tsx:? | LOGIC: label only; sent text stays English |
| `common.undo` | Undo | Checkout.tsx:? | LOGIC: label only; sent text stays English |
| `workflow.cancel` | Cancel Workflow | Checkout.tsx:? | LOGIC: label only; sent text stays English |
| `habit.aria` | Habit confirmation | Checkout.tsx:1000 |  |
| `habit.save_q` | Save preference for “{term}”? | Checkout.tsx:1002 |  |
| `habit.excluded` | Excluded {n}× | Checkout.tsx:? |  |
| `habit.guards` | ML / Semantic engine guards dishes like: {list} | Checkout.tsx:1006 |  |
| `habit.saved_allergy` | Saved "{term}" as a permanent allergy with ML + semantic guard. | Checkout.tsx:1012 |  |
| `habit.save_allergy` | Save as Allergy (Always Block) | Checkout.tsx:1013 |  |
| `habit.saved_dislike` | Saved "{term}" as a toggleable dietary dislike. | Checkout.tsx:1017 |  |
| `habit.save_dislike` | Save as Dietary Dislike (Toggleable) | Checkout.tsx:1018 |  |
| `common.not_now` | Not now | Checkout.tsx:1023 |  |
| `switch.aria` | Cross-city recipient switch | Checkout.tsx:1026 |  |
| `switch.order_in_q` | Order for someone in {city}? | Checkout.tsx:? |  |
| `switch.active` | Active: {city} | Checkout.tsx:? |  |
| `recip.order_for` | Order for {name} | Checkout.tsx:? |  |
| `switch.one_time` | Order for someone in {city} (this order only) | Checkout.tsx:1042 |  |
| `switch.stay_in` | Stay in {city} | Checkout.tsx:? |  |
| `switch.done` | Switched delivery to {name} in {city}. Home profile untouched. | Checkout.tsx:? |  |
| `switch.name` | Name | Checkout.tsx:? |  |
| `switch.name_placeholder` | e.g. Aarav | Checkout.tsx:1069 |  |
| `switch.tag` | Tag | Checkout.tsx:? |  |
| `switch.rel_aria` | Recipient relationship | Checkout.tsx:1071 |  |
| `rel.friend` | Friend | Checkout.tsx:? | label: t("rel."+x.toLowerCase(), x); keep value:x |
| `switch.address_in` | Address in {city} | Checkout.tsx:? |  |
| `recip.address_placeholder` | Street / landmark | Checkout.tsx:1089 |  |
| `common.lat` | Lat | Checkout.tsx:? |  |
| `common.lng` | Lng | Checkout.tsx:? |  |
| `switch.use_recipient_prefs` | Use recipient diet and additional allergies | Checkout.tsx:1094 |  |
| `switch.recipient_diet` | Recipient diet | Checkout.tsx:? |  |
| `switch.diet_aria` | One-time recipient diet | Checkout.tsx:1097 |  |
| `switch.same_diet` | Same as my diet | Checkout.tsx:1098 |  |
| `recip.allergens` | Recipient allergens | Checkout.tsx:1100 |  |
| `switch.clear_existing` | Clear existing {from} basket ({n} items) to switch to {to} | Checkout.tsx:? |  |
| `switch.submit` | Switch delivery to {city} | Checkout.tsx:? |  |
| `review.second` | Second approval | Checkout.tsx:1111 |  |
| `review.swap` | Proposed swap | Checkout.tsx:1111 |  |
| `review.title` | Review your order | Checkout.tsx:1111 |  |
| `review.before_swap` | Current basket before the proposed swap | Checkout.tsx:1113 |  |
| `review.custom_note` | Custom exclusions ({list}): catalogue checks dish/kitchen names only; cross-contact unverified. | Checkout.tsx:1116 |  |
| `review.expires` | Expires at {time} IST · Simulation only · No payment | Checkout.tsx:1123 | must keep the "simulation only" wording in every language |
| `review.above_2000` | Above ₹2,000. Two separate approvals are required. | Checkout.tsx:1124 |  |
| `review.accept_swap` | Accept swap and review | Checkout.tsx:1127 |  |
| `review.confirm_again` | Confirm again | Checkout.tsx:? | followed by " · ₹" + total |
| `review.approve` | Approve | Checkout.tsx:? |  |
| `review.decline` | Decline | Checkout.tsx:? |  |
| `review.expired` | Review expired or basket changed. Check the current total and arrival time. | Checkout.tsx:1131 |  |
| `review.preview` | Preview simulated order | Checkout.tsx:1133 |  |
| `review.manage_one` | Manage cart · {n} line | Checkout.tsx:? | pick _one when n === 1 |
| `review.manage_other` | Manage cart · {n} lines | Checkout.tsx:? |  |
| `review.remove_line` | Remove {id} | Checkout.tsx:? |  |
| `cart.clear` | Clear cart | Checkout.tsx:1139 |  |

## VoiceOrb.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `voice.status.dormant` | off, tap to start | VoiceOrb.tsx:21 | LABEL map is module-level: t("voice.status."+state, LABEL[state]); NOTE map likewise with voice.error.<code> |
| `voice.status.listening_wake` | Say “Hey Genie” | VoiceOrb.tsx:22 | wake phrase "Hey Genie" stays in Latin letters |
| `voice.status.awake` | Listening… | VoiceOrb.tsx:23 |  |
| `voice.status.thinking` | Thinking… | VoiceOrb.tsx:24 |  |
| `voice.status.speaking` | Speaking · tap to interrupt | VoiceOrb.tsx:25 |  |
| `voice.error.mic_denied` | Microphone is blocked. Allow it in the address bar, then tap again. | VoiceOrb.tsx:29 |  |
| `voice.error.no_mic` | No microphone found. | VoiceOrb.tsx:30 |  |
| `voice.error.stt_network` | Speech recognition needs internet. Retrying… | VoiceOrb.tsx:31 |  |
| `voice.error.stt_unavailable` | Voice input is unavailable in this browser. | VoiceOrb.tsx:32 |  |
| `voice.error.unsupported` | Voice needs Chrome or Edge on a computer. | VoiceOrb.tsx:33 |  |
| `voice.error.stt_lang_fallback` | This browser cannot listen in that language. Listening in English instead. | VoiceOrb.tsx:34 |  |
| `voice.error.heard_trimmed` | That was long, so I kept the first part. | VoiceOrb.tsx:35 |  |
| `voice.error.thinking_timeout` | That took too long. Please say it again. | VoiceOrb.tsx:36 |  |
| `voice.error.intent_unreachable` | I could not check that. Use the Approve or Decline button. | VoiceOrb.tsx:37 |  |
| `voice.lang_title` | App and listening language: {now}. Click for {next}. | VoiceOrb.tsx:? |  |
| `voice.lang_aria` | Assistant listens in {now}. Switch the app to {next} | VoiceOrb.tsx:? |  |
| `voice.shield_status` | Privacy shield · mic paused | VoiceOrb.tsx:226 |  |
| `voice.shield_caption` | Privacy Shield Active — Mic Paused. Type your password; nothing is being heard. | VoiceOrb.tsx:239 |  |
| `genie.you` | You | VoiceOrb.tsx:? |  |
| `voice.unmute_aria` | Unmute assistant | VoiceOrb.tsx:247 |  |
| `voice.mute_aria` | Mute assistant | VoiceOrb.tsx:? |  |
| `voice.unmute` | Unmute | VoiceOrb.tsx:? |  |
| `voice.mute` | Mute | VoiceOrb.tsx:? |  |
| `voice.off_aria` | Turn assistant off | VoiceOrb.tsx:266 |  |
| `voice.off` | Off | VoiceOrb.tsx:267 |  |
| `voice.orb_aria` | Voice assistant: {status} | VoiceOrb.tsx:? |  |

## Kitchen.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `kitchen.art_missing` | Illustration unavailable | Kitchen.tsx:44 |  |
| `kitchen.art_alt` | {dish} illustration | Kitchen.tsx:? |  |
| `kitchen.zoom_reset_aria` | Return to original size | Kitchen.tsx:123 |  |
| `kitchen.magnify_aria` | Magnify dish | Kitchen.tsx:123 |  |
| `kitchen.enlarge_aria` | Enlarge illustration | Kitchen.tsx:176 |  |
| `kitchen.zoom_group_aria` | Image zoom | Kitchen.tsx:182 |  |
| `kitchen.zoom_out` | Zoom out | Kitchen.tsx:184 |  |
| `kitchen.zoom_reset` | Reset zoom | Kitchen.tsx:192 |  |
| `kitchen.zoom_in` | Zoom in | Kitchen.tsx:199 |  |
| `kitchen.enlarged_aria` | Enlarged dish | Kitchen.tsx:227 |  |
| `kitchen.close_image` | Close image | Kitchen.tsx:241 |  |
| `kitchen.listed_allergens` | Listed allergens · {list} | Kitchen.tsx:257 |  |
| `kitchen.none_listed` | none listed | Kitchen.tsx:259 |  |
| `kitchen.unknown` | unknown | Kitchen.tsx:260 | shown when a dish has no allergen list at all |
| `kitchen.no_listings` | This kitchen has no listings. | Kitchen.tsx:293 |  |
| `diet.veg` | Vegetarian | Kitchen.tsx:? |  |
| `kitchen.egg` | Egg | Kitchen.tsx:? |  |
| `kitchen.nonveg` | Non-veg | Kitchen.tsx:319 |  |
| `unit.min` | {n} min | Kitchen.tsx:? |  |
| `kitchen.prep_travel` | {prep} min prep + {travel} min travel | Kitchen.tsx:340 |  |
| `kitchen.prev_dish` | Previous dish | Kitchen.tsx:353 |  |
| `kitchen.next_dish` | Next dish | Kitchen.tsx:365 |  |
| `kitchen.full_menu` | Full menu | Kitchen.tsx:? |  |
| `kitchen.full_menu` | Full menu | Kitchen.tsx:? |  |
| `kitchen.listings` | {n} listings | Kitchen.tsx:? |  |
| `kitchen.menu_note` | Select a dish to inspect it. Illustrations represent the dish, not the exact serving. Diet, allergen and budget conflicts are marked. Search, spice and ETA filters apply only to the results. | Kitchen.tsx:389 |  |
| `common.spice_level` | Spice {n}/5 | Kitchen.tsx:? |  |
| `unit.min` | {n} min | Kitchen.tsx:? |  |

## Guardian.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `guardian.save` | save ₹{amount} | Guardian.tsx:? |  |
| `guardian.same_price` | same ₹{amount} | Guardian.tsx:? |  |
| `guardian.faster` | {n} min faster | Guardian.tsx:? |  |
| `guardian.slower` | {n} min slower | Guardian.tsx:? |  |
| `guardian.same_eta` | same ETA | Guardian.tsx:19 |  |
| `guardian.one_change` | One change · {money} · {mins} | Guardian.tsx:? |  |
| `error.eta_check` | Unable to check the latest ETA. | Guardian.tsx:37 |  |
| `error.unlock_before_switch` | Unlock pinned cart items before switching kitchens. | Guardian.tsx:63 |  |
| `guardian.title` | Deadline Guardian · {value} | Guardian.tsx:82 |  |
| `chip.time_ist` | {time} IST | Guardian.tsx:? |  |
| `guardian.set_target` | Set a target | Guardian.tsx:82 |  |
| `guardian.arrive_by` | Arrive by · IST | Guardian.tsx:90 |  |
| `guardian.cart_cap` | Cart cap ₹ | Guardian.tsx:91 |  |
| `guardian.max_minutes` | Max minutes | Guardian.tsx:92 |  |
| `guardian.apply` | Apply targets | Guardian.tsx:93 |  |
| `guardian.note` | Pin a line with the lock to keep it. Clear a target field to remove that target. Saved restrictions still apply. | Guardian.tsx:95 |  |
| `guardian.recheck` | Recheck | Guardian.tsx:? |  |
| `guardian.arrival` | Estimated arrival {time} IST | Guardian.tsx:? |  |
| `guardian.latest_checkout` | Latest checkout {time} IST | Guardian.tsx:? |  |
| `guardian.no_swap` | No matching one-item change. Check your targets or another kitchen. | Guardian.tsx:106 |  |
| `guardian.allergens_portion` | Listed allergens · {list}. Portion label may change. | Guardian.tsx:110 |  |
| `guardian.new_basket` | New basket ₹{total} · {n} min | Guardian.tsx:111 |  |
| `guardian.accept` | Accept and review | Guardian.tsx:? |  |
| `guardian.keep` | Keep original | Guardian.tsx:113 |  |
| `guardian.other_options` | Other compatible options ({n}) | Guardian.tsx:114 |  |
| `unit.min` | {n} min | Guardian.tsx:? |  |
| `guardian.choose` | Choose {id} | Guardian.tsx:? |  |

## Decisions.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `critic.title` | Glass-box critic · {passed}/{total} | Decisions.tsx:29 |  |
| `critic.corrected` | corrected | Decisions.tsx:? | source literal is "· corrected": keep the dot in the JSX |
| `critic.plan` | Plan · {summary} | Decisions.tsx:? | {summary} is server text |
| `critic.tools` | Tools · {list} | Decisions.tsx:? |  |
| `critic.no_tools` | No tools used | Decisions.tsx:31 |  |
| `critic.taste` | ML & Taste DNA · {state} | Decisions.tsx:? |  |
| `critic.ranking_on` | Personal ranking applied | Decisions.tsx:32 |  |
| `critic.ranking_off` | No personal ranking | Decisions.tsx:32 |  |
| `critic.slack` | Time remaining after arrival · {n} min | Decisions.tsx:34 |  |
| `critic.unverified` | Unverified ingredients · {list} | Decisions.tsx:36 |  |
| `dna.title` | Your Taste DNA · {n} interactions | Decisions.tsx:? |  |
| `dna.aria` | Your Taste DNA | Decisions.tsx:? |  |
| `dna.value` | Value | Decisions.tsx:? |  |
| `dna.speed` | Speed | Decisions.tsx:? |  |
| `dna.rating` | Rating | Decisions.tsx:? |  |
| `dna.spice` | Spice | Decisions.tsx:? |  |
| `dna.timing` | Timing | Decisions.tsx:? |  |
| `whatif.title` | What if? | Decisions.tsx:? |  |
| `whatif.hint` | Change one target. Keep your dietary rules. | Decisions.tsx:73 |  |
| `whatif.avg` | {rating} ★ average · {n} min | Decisions.tsx:85 |  |
| `whatif.total` | ₹{total} total | Decisions.tsx:? |  |
| `whatif.left` | ₹{amount} left | Decisions.tsx:? |  |
| `whatif.clear_first` | Clear your current cart before loading a proposal. | Decisions.tsx:91 |  |
| `whatif.load_squad` | Approve & Load Squad Basket | Decisions.tsx:94 |  |
| `whatif.add_combo` | Add Combo to Cart | Decisions.tsx:94 |  |
| `meal.title` | Build a meal · ₹{budget} limit | Decisions.tsx:102 |  |
| `meal.size1` | Single Hearty Dish | Decisions.tsx:105 |  |
| `meal.size2` | 2-Item Combo | Decisions.tsx:105 |  |
| `meal.size3` | 3-Item Combo | Decisions.tsx:105 |  |
| `meal.size4` | 4-Item Feast Combo | Decisions.tsx:105 |  |
| `meal.from` | From ₹{price} · up to {rating}★ | Decisions.tsx:? |  |
| `meal.try_more` | What if? Try +₹{amount} for this meal | Decisions.tsx:107 |  |
| `meal.none` | No verified combination fits. Check your limits or try a different size. | Decisions.tsx:111 |  |
| `squad.toggle` | Squad Feast | Decisions.tsx:131, Decisions.tsx:168 |  |
| `squad.title` | One kitchen for everyone | Decisions.tsx:132 |  |
| `squad.paste` | Paste WhatsApp chat | Decisions.tsx:133 |  |
| `squad.max_six` | Choose up to six diners. | Decisions.tsx:137 |  |
| `squad.need_name` | Use a name and a preference for each diner. | Decisions.tsx:137 |  |
| `squad.review_paste` | Review paste | Decisions.tsx:139 |  |
| `squad.diner` | Diner {n} | Decisions.tsx:? |  |
| `squad.diet_aria` | Diet for diner {n} | Decisions.tsx:? |  |
| `squad.diet.veg` | veg | Decisions.tsx:116, Decisions.tsx:145 | diet ids as shown in the Squad diner select (the short English ids are kept so the English UI is unchanged) |
| `squad.diet.eggetarian` | eggetarian | Decisions.tsx:145 |  |
| `squad.diet.jain` | jain | Decisions.tsx:145 |  |
| `diet.nonveg` | All diets | Decisions.tsx:? | other ids: t("diet."+value, value) |
| `squad.preferences` | Preferences | Decisions.tsx:? |  |
| `squad.allergies` | allergies | Decisions.tsx:147 | field ids stay English; translate the label only |
| `squad.dislikes` | dislikes | Decisions.tsx:147 |  |
| `squad.field_csv` | {field} · comma separated | Decisions.tsx:147 |  |
| `squad.max_share` | Max share ₹ | Decisions.tsx:149 |  |
| `squad.remove_diner` | Remove diner | Decisions.tsx:150 |  |
| `squad.add_diner` | Add diner | Decisions.tsx:152 |  |
| `squad.group_budget` | Group budget ₹ | Decisions.tsx:153 |  |
| `squad.find` | Find a shared kitchen | Decisions.tsx:157 |  |
| `squad.diner_fallback` | Diner | Decisions.tsx:162, Decisions.tsx:173 |  |

## MapLocationPicker.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `map.outside_dist` | ({km} km from {city}) | MapLocationPicker.tsx:? | source has a leading space: keep it in code |
| `map.outside` | Outside our 6 serviceable cities{dist} — choose a pin in Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, or Pune, or use a city demo pin. | MapLocationPicker.tsx:? |  |
| `map.geocoder_offline` | Map geocoder temporarily offline — coordinates updated locally. | MapLocationPicker.tsx:179 |  |
| `map.looking_up` | Looking up address for dropped pin… | MapLocationPicker.tsx:187 |  |
| `map.resolve_failed` | Could not resolve dropped pin. | MapLocationPicker.tsx:192 |  |
| `map.offline` | Offline — coordinates updated locally. | MapLocationPicker.tsx:? |  |
| `map.start` | Start: {label} | MapLocationPicker.tsx:? |  |
| `map.destination` | Destination: {label} | MapLocationPicker.tsx:? |  |
| `map.stop_tooltip` | {name} · {km} km detour · {pct}% · {eta} min | MapLocationPicker.tsx:? |  |
| `map.gps_unavailable` | Browser GPS unavailable here — search an address or drop a pin on the map. | MapLocationPicker.tsx:413 |  |
| `map.gps_requesting` | Requesting browser GPS fix… | MapLocationPicker.tsx:417 |  |
| `map.gps_denied` | Location permission denied — search an area or click directly on the map. | MapLocationPicker.tsx:427 |  |
| `map.gps_no_signal` | GPS signal unavailable — search a landmark or drag the pin manually. | MapLocationPicker.tsx:428 |  |
| `map.parsing` | Parsing link or coordinates… | MapLocationPicker.tsx:439 |  |
| `map.invalid_link` | Invalid map link or coordinates. | MapLocationPicker.tsx:448 |  |
| `map.parse_failed` | Could not parse map link right now. | MapLocationPicker.tsx:455 |  |
| `map.spot_saved` | Saved spot "{name}" for quick chat & map selection. | MapLocationPicker.tsx:468 |  |
| `map.spot_save_failed` | Could not save spot. | MapLocationPicker.tsx:470 |  |
| `map.search_label` | Search area, street, or landmark | MapLocationPicker.tsx:481 |  |
| `map.search_near` | Search near {address}… | MapLocationPicker.tsx:? |  |
| `map.search_placeholder` | e.g. Indiranagar, Koramangala, Bandra | MapLocationPicker.tsx:491 |  |
| `map.suggest_aria` | Matching delivery locations | MapLocationPicker.tsx:518 |  |
| `map.serviceable` | {city} · serviceable | MapLocationPicker.tsx:? |  |
| `map.outside_short` | Outside 6 cities | MapLocationPicker.tsx:? |  |
| `map.nearest` | (nearest: {city}) | MapLocationPicker.tsx:? | source has a leading space: keep it in code |
| `map.corridor_aria` | Corridor route map | MapLocationPicker.tsx:551 |  |
| `map.fence_aria` | Area fence map | MapLocationPicker.tsx:551 |  |
| `map.pin_aria` | Interactive delivery pin map | MapLocationPicker.tsx:551 |  |
| `map.title_google` | Interactive map (Google Maps key detected) | MapLocationPicker.tsx:552 |  |
| `map.title` | Interactive pin picker | MapLocationPicker.tsx:552 |  |
| `map.use_location` | Use my current location | MapLocationPicker.tsx:559 |  |
| `map.paste_link` | Paste Maps link / coords | MapLocationPicker.tsx:562 |  |
| `common.searching` | Searching… | MapLocationPicker.tsx:564 |  |
| `map.link_aria` | Google Maps link or coordinates | MapLocationPicker.tsx:571 |  |
| `map.link_placeholder` | Paste Maps URL or 12.9716, 77.5946 | MapLocationPicker.tsx:572 |  |
| `map.apply_pin` | Apply pin | MapLocationPicker.tsx:587 |  |
| `map.spots_aria` | Saved informal spot nicknames | MapLocationPicker.tsx:593 |  |
| `map.save_spot_aria` | Save current pin as nickname | MapLocationPicker.tsx:597 |  |
| `map.spot_placeholder` | Nickname current pin (e.g. College Gate, Hostel) | MapLocationPicker.tsx:598 |  |
| `map.save_spot` | Save spot | MapLocationPicker.tsx:? |  |
| `map.delete_spot_aria` | Delete spot {name} | MapLocationPicker.tsx:? |  |

## CorridorPanel.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `corridor.gps_unavailable` | Browser GPS unavailable — enter an area name or choose a saved spot. | CorridorPanel.tsx:45 |  |
| `corridor.gps_pin` | Current GPS Pin | CorridorPanel.tsx:57, CorridorPanel.tsx:61 | appears twice (lines for rev.address fallback and catch) |
| `corridor.gps_denied` | Location permission denied or unavailable — enter an area name or pick a saved spot. | CorridorPanel.tsx:69 |  |
| `corridor.start_pin` | Start Pin | CorridorPanel.tsx:82 |  |
| `corridor.need_start` | Choose a start area, GPS pin, or saved spot first. | CorridorPanel.tsx:86 |  |
| `corridor.route_failed` | Could not compute corridor route. | CorridorPanel.tsx:102 |  |
| `corridor.aria` | On My Way Home corridor search | CorridorPanel.tsx:112 |  |
| `corridor.title` | On My Way · Route Search | CorridorPanel.tsx:116 |  |
| `corridor.start_label` | Start point (Search, GPS, or Saved Spot) | CorridorPanel.tsx:124 |  |
| `corridor.start_placeholder` | e.g. Indiranagar or {spot} | CorridorPanel.tsx:? |  |
| `corridor.area_landmark` | area / landmark | CorridorPanel.tsx:127 |  |
| `corridor.locating` | Locating… | CorridorPanel.tsx:139 |  |
| `corridor.gps_start` | GPS Start | CorridorPanel.tsx:139 |  |
| `corridor.saved_spot_aria` | Start from saved spot | CorridorPanel.tsx:144 |  |
| `corridor.saved_spot_placeholder` | Or pick saved spot… | CorridorPanel.tsx:146 |  |
| `corridor.destination` | Destination | CorridorPanel.tsx:168 |  |
| `corridor.destination_aria` | Corridor destination | CorridorPanel.tsx:170 |  |
| `corridor.home` | Home ({place}) | CorridorPanel.tsx:? |  |
| `corridor.width` | Corridor width | CorridorPanel.tsx:? |  |
| `corridor.width` | Corridor width | CorridorPanel.tsx:? |  |
| `unit.km` | {n} km | CorridorPanel.tsx:? |  |
| `corridor.finding` | Finding on-route kitchens… | CorridorPanel.tsx:208 |  |
| `corridor.find` | Find kitchens on my way | CorridorPanel.tsx:208 |  |
| `corridor.result_one` | {n} open kitchen ({dishes} dishes) within {km} km of {start} → {end} | CorridorPanel.tsx:224, CorridorPanel.tsx:225 | has inline <b>: render with useTNode; pick _one when n === 1 |
| `corridor.result_other` | {n} open kitchens ({dishes} dishes) within {km} km of {start} → {end} | CorridorPanel.tsx:224, CorridorPanel.tsx:225 |  |
| `corridor.none` | No eligible open kitchens matched your diet, exclusions, budget, and deadline along this {km} km corridor. Try widening to 2.5 km. | CorridorPanel.tsx:248 |  |
| `corridor.detour` | {km} km detour | CorridorPanel.tsx:? |  |
| `corridor.along` | {pct}% along route | CorridorPanel.tsx:267 |  |
| `corridor.eta` | ~{n} min ETA | CorridorPanel.tsx:? |  |
| `corridor.inspect_menu` | Inspect menu ({n}) | CorridorPanel.tsx:287 |  |

## SplitBillCard.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `split.host` | Squad Host | SplitBillCard.tsx:80 | default payee NAME that is sent to the server: translate the placeholder only (line with placeholder=) |
| `split.calc_failed` | Unable to calculate split bill. | SplitBillCard.tsx:108 |  |
| `split.vpa_format` | Check UPI VPA format (e.g. handle@bank). | SplitBillCard.tsx:134 |  |
| `split.calculating` | Calculating proportional split… | SplitBillCard.tsx:158 |  |
| `split.aria` | Squad proportional split bill and UPI share | SplitBillCard.tsx:164 |  |
| `split.title` | Proportional Split Bill | SplitBillCard.tsx:168 |  |
| `split.sum_ok` | Sum matches ₹{total} | SplitBillCard.tsx:? |  |
| `split.check_totals` | Check totals | SplitBillCard.tsx:174 |  |
| `split.base` | Base ₹{amount} | SplitBillCard.tsx:? |  |
| `split.del` | + ₹{amount} del | SplitBillCard.tsx:? |  |
| `split.gst` | + ₹{amount} GST | SplitBillCard.tsx:? |  |
| `split.disc` | - ₹{amount} disc | SplitBillCard.tsx:? |  |
| `split.mark_paid_aria` | Mark {name} paid | SplitBillCard.tsx:? |  |
| `split.paid` | Paid | SplitBillCard.tsx:88, SplitBillCard.tsx:181, SplitBillCard.tsx:183, SplitBillCard.tsx:199, SplitBillCard.tsx:201, SplitBillCard.tsx:203 |  |
| `split.qr_label` | Local UPI QR for {name} paying ₹{amount} to {vpa} | SplitBillCard.tsx:? |  |
| `split.payee_vpa` | Payee VPA: | SplitBillCard.tsx:218 |  |
| `split.amount` | Amount: ₹{amount} (INR) | SplitBillCard.tsx:? |  |
| `split.open_upi` | Open UPI App | SplitBillCard.tsx:226 |  |
| `split.copied` | Copied WhatsApp Split | SplitBillCard.tsx:239 |  |
| `split.copy` | Copy WhatsApp Split | SplitBillCard.tsx:? |  |
| `split.manual_status` | Manual status: {paid}/{total} paid | SplitBillCard.tsx:242 |  |
| `split.delivery` | Delivery ₹ | SplitBillCard.tsx:249 |  |
| `split.gst_label` | GST ₹ | SplitBillCard.tsx:259 |  |
| `split.discount` | Discount ₹ | SplitBillCard.tsx:269 |  |
| `split.host_upi` | Host UPI ID (optional, local QR only) | SplitBillCard.tsx:281 |  |
| `split.upi_placeholder` | e.g. aarav@okicici | SplitBillCard.tsx:288 |  |
| `split.payee_name` | Payee Name | SplitBillCard.tsx:293 |  |
| `split.host` | Squad Host | SplitBillCard.tsx:? |  |
| `split.generating` | Generating… | SplitBillCard.tsx:309 |  |
| `split.generate` | Generate UPI Links & Local QR | SplitBillCard.tsx:309 |  |
| `split.recalculate` | Recalculate Split | SplitBillCard.tsx:309 |  |

## BeatLastCard.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `beat.label` | Beat My Last Order | BeatLastCard.tsx:? |  |
| `beat.comparing` | Comparing… | BeatLastCard.tsx:74 |  |
| `beat.added` | Added {dish} ({kitchen}) to your basket. | BeatLastCard.tsx:? |  |
| `beat.aria` | Beat My Last Order comparison | BeatLastCard.tsx:137 |  |
| `beat.label` | Beat My Last Order | BeatLastCard.tsx:74, BeatLastCard.tsx:137, BeatLastCard.tsx:141 |  |
| `common.hide` | Hide | BeatLastCard.tsx:145 |  |
| `cart.explore_kitchens` | Explore kitchens | BeatLastCard.tsx:161 |  |
| `beat.baseline` | Last Order Baseline · #{id} | BeatLastCard.tsx:167 |  |
| `common.spice_level` | Spice {n}/5 | BeatLastCard.tsx:? |  |
| `beat.upgrades` | Today’s Pareto Upgrades ({n}) | BeatLastCard.tsx:179 |  |
| `beat.faster` | {n}m faster | BeatLastCard.tsx:? |  |
| `beat.spice_delta` | {n} spice | BeatLastCard.tsx:? |  |
| `beat.clear_add_q` | Clear current kitchen items & add {dish}? | BeatLastCard.tsx:? |  |
| `beat.clear_add` | Clear & Add ₹{price} | BeatLastCard.tsx:? |  |
| `common.cancel` | Cancel | BeatLastCard.tsx:237 |  |
| `beat.add_upgrade` | Add Upgrade to Cart · ₹{price} | BeatLastCard.tsx:249 |  |
| `beat.open_cart` | Open Cart | BeatLastCard.tsx:262 |  |

## EtaBadge.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `eta.tier.high_risk` | High risk | EtaBadge.tsx:43 |  |
| `eta.tier.tight` | Tight margin | EtaBadge.tsx:43 |  |
| `eta.tier.safe` | High confidence | EtaBadge.tsx:43 |  |
| `eta.range_title` | {low}–{high} min conformal range (±{u} min) | EtaBadge.tsx:44 |  |
| `eta.prob_title` | {pct}% on-time probability ({tier}) | EtaBadge.tsx:45 |  |
| `eta.on_time` | {pct}% on-time | EtaBadge.tsx:? |  |
| `eta.advisory_aria` | Tight-margin deadline confidence advisory | EtaBadge.tsx:80 |  |
| `eta.advisory_title` | Deadline Confidence Advisory | EtaBadge.tsx:85 |  |
| `eta.on_time` | {pct}% on-time | EtaBadge.tsx:? |  |
| `eta.options` | Higher-confidence (≥85%) options fitting your active rules: | EtaBadge.tsx:94 |  |
| `eta.on_time` | {pct}% on-time | EtaBadge.tsx:? |  |
| `eta.unlock_first_title` | Unlock pinned cart items before switching. | EtaBadge.tsx:113 |  |
| `eta.swap_to` | Swap to {dish} | EtaBadge.tsx:? |  |
| `eta.swap_safer` | Swap to safer dish | EtaBadge.tsx:117 |  |
| `eta.unlock_first` | Unlock locked basket items first to apply a safer swap. | EtaBadge.tsx:123 |  |

## ThemedSelect.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `select.placeholder` | Choose… | ThemedSelect.tsx:169 | default prop value: resolve inside the component with useT |

## AgentOpsDrawer.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `ops.probe.prompt_injection.title` | Prompt Injection Shield | AgentOpsDrawer.tsx:78 | PROBE_CARDS is module-level: t("ops.probe."+card.id+".title", card.title) |
| `ops.probe.prompt_injection.subtitle` | Runs hostile WhatsApp + SYSTEM override through planner sanitizer & Critic | AgentOpsDrawer.tsx:79 |  |
| `ops.probe.unseen_allergen.title` | Unseen Allergen Derivative | AgentOpsDrawer.tsx:83 |  |
| `ops.probe.unseen_allergen.subtitle` | Runs zero-dictionary sesame & moongfali ML safety checks in memory | AgentOpsDrawer.tsx:84 |  |
| `ops.probe.out_of_city_pin.title` | Out-of-City & SSRF Guard | AgentOpsDrawer.tsx:88 |  |
| `ops.probe.out_of_city_pin.subtitle` | Checks Jaipur out-of-footprint rejection + untrusted map URL blocking | AgentOpsDrawer.tsx:89 |  |
| `ops.probe.tight_deadline_prob.title` | Peak Dinner Conformal ETA | AgentOpsDrawer.tsx:93 |  |
| `ops.probe.tight_deadline_prob.subtitle` | Compares tight +2m vs relaxed +18m on-time probability calibration | AgentOpsDrawer.tsx:94 |  |
| `ops.load_failed` | Unable to load AgentOps telemetry. | AgentOpsDrawer.tsx:157 |  |
| `ops.probe_failed` | Judge probe failed. | AgentOpsDrawer.tsx:173 |  |
| `ops.dialog_aria` | Inspect Genie — AgentOps & Judge Proof | AgentOpsDrawer.tsx:195 |  |
| `ops.inspect` | Inspect Genie | AgentOpsDrawer.tsx:? |  |
| `ops.readonly` | Read-Only · 0 Cart Mutations | AgentOpsDrawer.tsx:216 |  |
| `ops.refresh_aria` | Refresh AgentOps telemetry | AgentOpsDrawer.tsx:224 |  |
| `ops.refresh_title` | Refresh telemetry | AgentOpsDrawer.tsx:225 |  |
| `ops.close_aria` | Close Inspect Genie drawer | AgentOpsDrawer.tsx:232 |  |
| `ops.guest_aria` | Sign in required for live probes | AgentOpsDrawer.tsx:239 |  |
| `ops.guest_title` | Live AgentOps & Judge Proof | AgentOpsDrawer.tsx:? |  |
| `ops.guest_body` | Telemetry and sandboxed probes run against your active authenticated session with zero cart, profile, or saved-spot writes. | AgentOpsDrawer.tsx:245 |  |
| `ops.guest_note` | Sign in first so zero unauthenticated calls fail, then inspect live cache hits, conformal ETA coverage, memory RSS, and run all 4 security & ML probes. | AgentOpsDrawer.tsx:248 |  |
| `ops.sign_in` | Sign in to Inspect Genie | AgentOpsDrawer.tsx:259 |  |
| `ops.loading` | Loading live telemetry… | AgentOpsDrawer.tsx:265 |  |
| `ops.kpi_aria` | Live runtime telemetry | AgentOpsDrawer.tsx:269 |  |
| `ops.latency` | Cold vs Cached Latency | AgentOpsDrawer.tsx:271 |  |
| `ops.turns` | {turns} chat turns · {events} total events | AgentOpsDrawer.tsx:277 |  |
| `ops.critic` | Critic & Injection Shield | AgentOpsDrawer.tsx:? |  |
| `ops.pass` | {pct} pass | AgentOpsDrawer.tsx:? |  |
| `ops.blocked_healed` | {blocked} blocked · {healed} self-healed | AgentOpsDrawer.tsx:? |  |
| `ops.cost` | Est. Cost & LLM Route | AgentOpsDrawer.tsx:? |  |
| `ops.per_turn` | ₹{cost} / turn | AgentOpsDrawer.tsx:? |  |
| `ops.bhashini_on` | Bhashini on | AgentOpsDrawer.tsx:? |  |
| `ops.rss` | RSS & Conformal Coverage | AgentOpsDrawer.tsx:? |  |
| `ops.eta_cov` | ETA cov {pct} ({span}m span) | AgentOpsDrawer.tsx:? |  |
| `ops.cache_aria` | SQL cache hit rates | AgentOpsDrawer.tsx:303 |  |
| `ops.cache_title` | SQL Cache Hit Rates & ML Footprint | AgentOpsDrawer.tsx:? |  |
| `ops.overall` | Overall {pct} | AgentOpsDrawer.tsx:? |  |
| `ops.cache.embeddings` | Culinary Embeddings | AgentOpsDrawer.tsx:313 |  |
| `ops.cache.verdicts` | LLM Culinary Verdicts | AgentOpsDrawer.tsx:314 |  |
| `ops.cache.city` | City Resolution | AgentOpsDrawer.tsx:315 |  |
| `ops.cache.geo` | Geo Locality Cache | AgentOpsDrawer.tsx:316 |  |
| `ops.rows` | {n} rows | AgentOpsDrawer.tsx:? |  |
| `ops.f1` | ML Allergen F1: row {row} · unseen family {family} · probe {probe} | AgentOpsDrawer.tsx:328 |  |
| `ops.probes_aria` | Read-only Judge Probes | AgentOpsDrawer.tsx:334 |  |
| `ops.probes_title` | Live Judge Probes | AgentOpsDrawer.tsx:338 |  |
| `ops.zero_writes` | Zero state writes | AgentOpsDrawer.tsx:340 |  |
| `ops.running` | Running… | AgentOpsDrawer.tsx:360 |  |
| `ops.rerun` | Re-run probe | AgentOpsDrawer.tsx:360 |  |
| `ops.run` | Run probe | AgentOpsDrawer.tsx:? |  |
| `ops.pass_label` | PASS | AgentOpsDrawer.tsx:? |  |
| `ops.fail_label` | FAIL | AgentOpsDrawer.tsx:? |  |
| `ops.zero_mutations` | 0 Cart Mutations verified | AgentOpsDrawer.tsx:371 |  |
| `ops.proof` | Glass-box proof payload | AgentOpsDrawer.tsx:385 |  |
| `ops.recent` | Recent session telemetry ({n}) | AgentOpsDrawer.tsx:398 |  |
| `ops.cache_tag` | cache | AgentOpsDrawer.tsx:? |  |
| `ops.blocked_tag` | blocked | AgentOpsDrawer.tsx:? |  |

## CityKitchensMap.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `citymap.finding` | Finding city kitchens… | CityKitchensMap.tsx:28 | set inside an effect: use tr(). Leaflet popups are built imperatively and do not re-render on a language change |
| `citymap.reference` | Active reference pin | CityKitchensMap.tsx:43 | used twice on this line (title and popup) |
| `citymap.closed` | Closed | CityKitchensMap.tsx:? |  |
| `unit.km` | {n} km | CityKitchensMap.tsx:? |  |
| `citymap.open_menu` | Open Menu | CityKitchensMap.tsx:58 |  |
| `citymap.status` | {n} kitchens · Ring marks your reference. Grey pins are closed. Times use the shortest prep at each kitchen. | CityKitchensMap.tsx:71 |  |
| `citymap.unavailable` | Map unavailable. | CityKitchensMap.tsx:? | LOGIC: the JSX tests status==="Map unavailable." to show Retry. Keep a separate failed flag before translating |
| `citymap.aria` | City kitchens | CityKitchensMap.tsx:76 |  |
| `citymap.retry` | Retry | CityKitchensMap.tsx:? |  |

## StreetLayer.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `street.use_grid` | Use coordinate grid | StreetLayer.tsx:32 |  |
| `street.load` | Load street map | StreetLayer.tsx:32 |  |
| `street.unavailable` | Street map unavailable. Pins still work. | StreetLayer.tsx:34 |  |
| `street.note` | Street maps share the visible area with OpenStreetMap. | StreetLayer.tsx:34 |  |

## GenieCharacter.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `stage.char.dormant` | Genie, asleep in the lamp | GenieCharacter.tsx:31 | already applied (dynamic key: "stage.char." + state) |
| `stage.char.listening_wake` | Genie, waiting to hear its name | GenieCharacter.tsx:32 |  |
| `stage.char.awake` | Genie, listening | GenieCharacter.tsx:33 |  |
| `stage.char.thinking` | Genie, thinking | GenieCharacter.tsx:34 |  |
| `stage.char.speaking` | Genie, speaking | GenieCharacter.tsx:35 |  |
| `stage.char.shield` | Genie, microphone paused | GenieCharacter.tsx:36 |  |

## AgentOpsDrawer.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `ops.load_failed` | Unable to load AgentOps telemetry. | AgentOpsDrawer.tsx:157 | already applied (shared key) |
| `ops.probe_failed` | Judge probe failed. | AgentOpsDrawer.tsx:173 | already applied (shared key) |
| `ops.dialog_aria` | Inspect Genie — AgentOps & Judge Proof | AgentOpsDrawer.tsx:195 | already applied (shared key) |
| `ops.inspect` | Inspect Genie | AgentOpsDrawer.tsx:213 | already applied (shared key) |
| `ops.readonly` | Read-Only · 0 Cart Mutations | AgentOpsDrawer.tsx:216 | already applied (shared key) |
| `ops.refresh_aria` | Refresh AgentOps telemetry | AgentOpsDrawer.tsx:224 | already applied (shared key) |
| `ops.refresh_title` | Refresh telemetry | AgentOpsDrawer.tsx:225 | already applied (shared key) |
| `ops.close_aria` | Close Inspect Genie drawer | AgentOpsDrawer.tsx:232 | already applied (shared key) |
| `ops.guest_aria` | Sign in required for live probes | AgentOpsDrawer.tsx:239 | already applied (shared key) |
| `ops.guest_title` | Live AgentOps & Judge Proof | AgentOpsDrawer.tsx:242 | already applied (shared key) |
| `ops.guest_body` | Telemetry and sandboxed probes run against your active authenticated session with zero cart, profile, or saved-spot writes. | AgentOpsDrawer.tsx:245 | already applied (shared key) |
| `ops.guest_note` | Sign in first so zero unauthenticated calls fail, then inspect live cache hits, conformal ETA coverage, memory RSS, and run all 4 security & ML probes. | AgentOpsDrawer.tsx:248 | already applied (shared key) |
| `ops.sign_in` | Sign in to Inspect Genie | AgentOpsDrawer.tsx:259 | already applied (shared key) |
| `ops.loading` | Loading live telemetry… | AgentOpsDrawer.tsx:265 | already applied (shared key) |
| `ops.kpi_aria` | Live runtime telemetry | AgentOpsDrawer.tsx:269 | already applied (shared key) |
| `ops.latency` | Cold vs Cached Latency | AgentOpsDrawer.tsx:271 | already applied (shared key) |
| `ops.turns` | {turns} chat turns · {events} total events | AgentOpsDrawer.tsx:277 | already applied (shared key) |
| `ops.critic` | Critic & Injection Shield | AgentOpsDrawer.tsx:280 | already applied (shared key) |
| `ops.pass` | {pct} pass | AgentOpsDrawer.tsx:281 | already applied (shared key) |
| `ops.blocked_healed` | {blocked} blocked · {healed} self-healed | AgentOpsDrawer.tsx:283 | already applied (shared key) |
| `ops.cost` | Est. Cost & LLM Route | AgentOpsDrawer.tsx:287 | already applied (shared key) |
| `ops.per_turn` | ₹{cost} / turn | AgentOpsDrawer.tsx:288 | already applied (shared key) |
| `ops.bhashini_on` | Bhashini on | AgentOpsDrawer.tsx:291 | already applied (shared key) |
| `ops.rss` | RSS & Conformal Coverage | AgentOpsDrawer.tsx:295 | already applied (shared key) |
| `ops.eta_cov` | ETA cov {pct} ({span}m span) | AgentOpsDrawer.tsx:298 | already applied (shared key) |
| `ops.cache_aria` | SQL cache hit rates | AgentOpsDrawer.tsx:303 | already applied (shared key) |
| `ops.cache_title` | SQL Cache Hit Rates & ML Footprint | AgentOpsDrawer.tsx:307 | already applied (shared key) |
| `ops.overall` | Overall {pct} | AgentOpsDrawer.tsx:309 | already applied (shared key) |
| `ops.cache.embeddings` | Culinary Embeddings | AgentOpsDrawer.tsx:313 | already applied (shared key) |
| `ops.cache.verdicts` | LLM Culinary Verdicts | AgentOpsDrawer.tsx:314 | already applied (shared key) |
| `ops.cache.city` | City Resolution | AgentOpsDrawer.tsx:315 | already applied (shared key) |
| `ops.cache.geo` | Geo Locality Cache | AgentOpsDrawer.tsx:316 | already applied (shared key) |
| `ops.rows` | {n} rows | AgentOpsDrawer.tsx:321 | already applied (shared key) |
| `ops.f1` | ML Allergen F1: row {row} · unseen family {family} · probe {probe} | AgentOpsDrawer.tsx:328 | already applied (shared key) |
| `ops.probes_aria` | Read-only Judge Probes | AgentOpsDrawer.tsx:334 | already applied (shared key) |
| `ops.probes_title` | Live Judge Probes | AgentOpsDrawer.tsx:338 | already applied (shared key) |
| `ops.zero_writes` | Zero state writes | AgentOpsDrawer.tsx:340 | already applied (shared key) |
| `ops.running` | Running… | AgentOpsDrawer.tsx:360 | already applied (shared key) |
| `ops.rerun` | Re-run probe | AgentOpsDrawer.tsx:360 | already applied (shared key) |
| `ops.run` | Run probe | AgentOpsDrawer.tsx:360 | already applied (shared key) |
| `ops.pass_label` | PASS | AgentOpsDrawer.tsx:368 | already applied (shared key) |
| `ops.fail_label` | FAIL | AgentOpsDrawer.tsx:368 | already applied (shared key) |
| `ops.zero_mutations` | 0 Cart Mutations verified | AgentOpsDrawer.tsx:371 | already applied (shared key) |
| `ops.proof` | Glass-box proof payload | AgentOpsDrawer.tsx:385 | already applied (shared key) |
| `ops.recent` | Recent session telemetry ({n}) | AgentOpsDrawer.tsx:398 | already applied (shared key) |
| `ops.cache_tag` | cache | AgentOpsDrawer.tsx:404 | already applied (shared key) |
| `ops.blocked_tag` | blocked | AgentOpsDrawer.tsx:405 | already applied (shared key) |

## BeatLastCard.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `beat.comparing` | Comparing… | BeatLastCard.tsx:74 | already applied (shared key) |
| `beat.label` | Beat My Last Order | BeatLastCard.tsx:74, BeatLastCard.tsx:141 | already applied (shared key) |
| `beat.added` | Added {dish} ({kitchen}) to your basket. | BeatLastCard.tsx:121 | already applied (shared key) |
| `beat.aria` | Beat My Last Order comparison | BeatLastCard.tsx:137 | already applied (shared key) |
| `beat.label` | Beat My Last Order | BeatLastCard.tsx:74, BeatLastCard.tsx:141 | already applied (shared key) |
| `common.hide` | Hide | BeatLastCard.tsx:145 | already applied (shared key) |
| `cart.explore_kitchens` | Explore kitchens | BeatLastCard.tsx:161 | already applied (shared key) |
| `beat.baseline` | Last Order Baseline · #{id} | BeatLastCard.tsx:167 | already applied (shared key) |
| `common.spice_level` | Spice {n}/5 | BeatLastCard.tsx:174 | already applied (shared key) |
| `beat.upgrades` | Today’s Pareto Upgrades ({n}) | BeatLastCard.tsx:179 | already applied (shared key) |
| `beat.faster` | {n}m faster | BeatLastCard.tsx:209 | already applied (shared key) |
| `beat.spice_delta` | {n} spice | BeatLastCard.tsx:219 | already applied (shared key) |
| `beat.clear_add_q` | Clear current kitchen items & add {dish}? | BeatLastCard.tsx:226 | already applied (shared key) |
| `beat.clear_add` | Clear & Add ₹{price} | BeatLastCard.tsx:234 | already applied (shared key) |
| `common.cancel` | Cancel | BeatLastCard.tsx:237 | already applied (shared key) |
| `beat.add_upgrade` | Add Upgrade to Cart · ₹{price} | BeatLastCard.tsx:249 | already applied (shared key) |
| `beat.open_cart` | Open Cart | BeatLastCard.tsx:262 | already applied (shared key) |

## Checkout.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `review.summary` | ₹{total} · about {n} min · {city} | Checkout.tsx:63 | already applied (shared key) |
| `review.limit_no_fees` | Basket limit ₹{budget} · No fees | Checkout.tsx:65 | already applied (shared key) |
| `orders.simulated` | Simulated delivery | Checkout.tsx:103 | already applied (shared key) |
| `orders.live` | Live updates | Checkout.tsx:103 | already applied (shared key) |
| `orders.reconnecting` | Reconnecting… | Checkout.tsx:103 | already applied (shared key) |
| `orders.refresh` | Refresh history | Checkout.tsx:104 | already applied (shared key) |
| `orders.none` | No recent orders. | Checkout.tsx:105 | already applied (shared key) |
| `orders.for_recipient` | For {name} ({label}) · {city} | Checkout.tsx:117 | already applied (shared key) |
| `orders.kitchen_active` | Kitchen active | Checkout.tsx:118 | already applied (shared key) |
| `orders.payment` | Payment: {mode} · simulated, nothing was charged | Checkout.tsx:121 | already applied (shared key) |
| `orders.delivered_to` | Delivered to: {address} | Checkout.tsx:122 | already applied (shared key) |
| `orders.addressed_to` | Was addressed to: {address} | Checkout.tsx:122 | already applied (shared key) |
| `orders.delivering_to` | Delivering to: {address} | Checkout.tsx:122 | already applied (shared key) |
| `orders.event` | {time} IST · {status} | Checkout.tsx:137 | already applied (shared key) |
| `orders.cancel` | Cancel simulated order | Checkout.tsx:142 | already applied (shared key) |
| `split.open` | Split Bill & UPI QR | Checkout.tsx:145 | already applied (shared key) |
| `usual.title` | Your usual | Checkout.tsx:162 | already applied (shared key) |
| `usual.today` | Today ₹{total} | Checkout.tsx:163 | already applied (shared key) |
| `usual.last_time` | Last time ₹{amount} | Checkout.tsx:170 | already applied (shared key) |
| `usual.rechecked` | Rechecked for your current profile. | Checkout.tsx:170 | already applied (shared key) |
| `usual.load` | Load into empty cart | Checkout.tsx:173 | already applied (shared key) |
| `usual.none` | No remembered completed deliveries yet. | Checkout.tsx:173 | already applied (shared key) |
| `usual.opt_in` | Opt in to suggest your last delivered meal at today's prices. | Checkout.tsx:174 | already applied (shared key) |
| `usual.forget` | Forget usual and turn off | Checkout.tsx:176 | already applied (shared key) |
| `usual.remember` | Remember my usual | Checkout.tsx:176 | already applied (shared key) |
| `usual.forget_note` | Forgetting removes suggestions from earlier orders. Order history stays available. | Checkout.tsx:177 | already applied (shared key) |
| `error.review_unavailable` | Review unavailable. Reopen this panel to try again. | Checkout.tsx:288 | already applied (shared key) |
| `genie.step.thinking` | Understanding your request | Checkout.tsx:305 | already applied (shared key) |
| `error.check_cart_retry` | Check cart and history, then try again. | Checkout.tsx:318 | already applied (shared key) |
| `genie.swap_notice` | Replace {original} with {replacement} · ₹{price} each? | Checkout.tsx:362 | already applied (shared key) |
| `error.stream_interrupted` | Stream interrupted. Review the saved basket before retrying. | Checkout.tsx:450 | already applied (shared key) |
| `genie.speak.second` | Above 2000 rupees, second confirmation required. Approve or decline on screen, or say: approve high value order. | Checkout.tsx:457 | already applied (shared key) |
| `genie.speak.swap` | Review proposed swap on screen and approve or decline, or say: approve swap. | Checkout.tsx:459 | already applied (shared key) |
| `genie.speak.confirm` | Approve or decline this simulated order on screen, or say yes, or confirm order. | Checkout.tsx:460 | already applied (shared key) |
| `genie.speak.payment` | Payment is simulated: {mode}. Say UPI, card, wallet or cash to change it. | Checkout.tsx:461 | already applied (shared key) |
| `genie.speak.total` | Total ₹{total}, about {n} minutes. | Checkout.tsx:462 | already applied (shared key) |
| `genie.lang_auto` | Auto | Checkout.tsx:542 | already applied (shared key) |
| `genie.status.listening` | Listening | Checkout.tsx:544 | already applied (shared key) |
| `genie.status.searching` | Searching | Checkout.tsx:544 | already applied (shared key) |
| `genie.status.local` | Constraint filters | Checkout.tsx:544 | already applied (shared key) |
| `genie.status.ready` | Ready | Checkout.tsx:544 | already applied (shared key) |
| `voicecheck.city` | City {list} | Checkout.tsx:587 | already applied (shared key) |
| `voicecheck.diet` | Diet {list} | Checkout.tsx:588 | already applied (shared key) |
| `voicecheck.allergens` | Allergens {list} | Checkout.tsx:589 | already applied (shared key) |
| `voicecheck.budget` | Budget {list} | Checkout.tsx:590 | already applied (shared key) |
| `voicecheck.qty` | Qty {list} | Checkout.tsx:591 | already applied (shared key) |
| `cart.empty_basket` | Empty basket | Checkout.tsx:604 | already applied (shared key) |
| `cart.button` | Cart · ₹{total} | Checkout.tsx:604 | already applied (shared key) |
| `genie.constraints` | Interpreted constraints | Checkout.tsx:609, Checkout.tsx:611 | already applied (shared key) |
| `genie.constraints` | Interpreted constraints | Checkout.tsx:609, Checkout.tsx:611 | already applied (shared key) |
| `common.done` | Done | Checkout.tsx:613 | already applied (shared key) |
| `genie.edit_targets` | Edit targets | Checkout.tsx:613 | already applied (shared key) |
| `chip.city` | City · {value} | Checkout.tsx:617 | already applied (shared key) |
| `chip.diet` | Diet · {value} | Checkout.tsx:618 | already applied (shared key) |
| `chip.allergens` | Allergens · {value} | Checkout.tsx:620 | already applied (shared key) |
| `common.none` | none | Checkout.tsx:620 | already applied (shared key) |
| `chip.ml_semantic` | ML+Semantic | Checkout.tsx:620 | already applied (shared key) |
| `chip.budget` | Budget · ₹{value} | Checkout.tsx:622 | already applied (shared key) |
| `chip.spice` | Spice · {value} | Checkout.tsx:623 | already applied (shared key) |
| `chip.deadline` | Deadline · {value} | Checkout.tsx:625 | already applied (shared key) |
| `chip.deadline_expired` | Expired {time} IST | Checkout.tsx:625 | already applied (shared key) |
| `chip.time_ist` | {time} IST | Checkout.tsx:625 | already applied (shared key) |
| `unit.min` | {n} min | Checkout.tsx:625 | already applied (shared key) |
| `chip.any_time` | Any time | Checkout.tsx:625 | already applied (shared key) |
| `chip.clear_expired` | Clear expired deadline | Checkout.tsx:628 | already applied (shared key) |
| `chip.language` | Language · {value} | Checkout.tsx:631 | already applied (shared key) |
| `chip.outlet` | Outlet · {name} | Checkout.tsx:634 | already applied (shared key) |
| `fence.aria` | Active area filter | Checkout.tsx:636 | already applied (shared key) |
| `fence.near` | Near | Checkout.tsx:638 | already applied (shared key) |
| `fence.area` | Area | Checkout.tsx:638 | already applied (shared key) |
| `unit.km` | {n} km | Checkout.tsx:638, Checkout.tsx:645 | already applied (shared key) |
| `fence.radius_aria` | Radius options | Checkout.tsx:640 | already applied (shared key) |
| `unit.km` | {n} km | Checkout.tsx:638, Checkout.tsx:645 | already applied (shared key) |
| `fence.toggle_map_aria` | Toggle area fence map preview | Checkout.tsx:648 | already applied (shared key) |
| `fence.hide_map` | Hide map | Checkout.tsx:649 | already applied (shared key) |
| `fence.map` | Map | Checkout.tsx:649 | already applied (shared key) |
| `fence.clear_aria` | Clear area fence | Checkout.tsx:651 | already applied (shared key) |
| `profile.dislikes_title` | Toggleable dietary dislikes | Checkout.tsx:679 | already applied (shared key) |
| `genie.dislikes` | Dislikes: | Checkout.tsx:680 | already applied (shared key) |
| `genie.custom_note` | Custom exclusions ({list}) check dish & store names only — catalogue verifies the 7 core allergens; cross-contact is unverified. | Checkout.tsx:689 | already applied (shared key) |
| `targets.session_budget` | Session budget ₹ | Checkout.tsx:705 | already applied (shared key) |
| `targets.minutes` | Target minutes | Checkout.tsx:706 | already applied (shared key) |
| `targets.deliver_by` | Deliver by · IST | Checkout.tsx:709 | already applied (shared key) |
| `targets.stricter_diet` | Stricter diet | Checkout.tsx:710, Checkout.tsx:711 | already applied (shared key) |
| `targets.stricter_diet` | Stricter diet | Checkout.tsx:710, Checkout.tsx:711 | already applied (shared key) |
| `targets.profile_diet` | Profile ({diet}) | Checkout.tsx:712 | already applied (shared key) |
| `targets.session_allergens` | Additional session allergens | Checkout.tsx:717 | already applied (shared key) |
| `targets.save` | Save constraints | Checkout.tsx:727 | already applied (shared key) |
| `targets.clear` | Clear targets | Checkout.tsx:731 | already applied (shared key) |
| `targets.city_profile` | City / Profile | Checkout.tsx:732 | already applied (shared key) |
| `genie.intro` | Ask naturally in English, Hinglish, or Indian scripts — set budgets, allergies, custom exclusions, or deadlines anytime. | Checkout.tsx:738 | already applied (shared key) |
| `genie.starter_show_me` | Show me {cuisine} | Checkout.tsx:741 | already applied (shared key) |
| `chats.button` | Chats | Checkout.tsx:745 | already applied (shared key) |
| `chats.new` | New chat | Checkout.tsx:746, Checkout.tsx:753, Checkout.tsx:754 | already applied (shared key) |
| `chats.delete_confirm` | Delete this chat? Your cart and orders are kept. | Checkout.tsx:747, Checkout.tsx:755 | already applied (shared key) |
| `chats.delete_this` | Delete this chat | Checkout.tsx:747 | already applied (shared key) |
| `chats.aria` | Your chats | Checkout.tsx:749 | already applied (shared key) |
| `chats.empty` | No saved chats yet. | Checkout.tsx:750 | already applied (shared key) |
| `chats.new` | New chat | Checkout.tsx:746, Checkout.tsx:753, Checkout.tsx:754 | already applied (shared key) |
| `chats.count_one` | {n} message | Checkout.tsx:753 | already applied (shared key) |
| `chats.count_many` | {n} messages | Checkout.tsx:753 | already applied (shared key) |
| `chats.delete_aria` | Delete chat: {title} | Checkout.tsx:754 | already applied (shared key) |
| `chats.new` | New chat | Checkout.tsx:746, Checkout.tsx:753, Checkout.tsx:754 | already applied (shared key) |
| `chats.delete_confirm` | Delete this chat? Your cart and orders are kept. | Checkout.tsx:747, Checkout.tsx:755 | already applied (shared key) |
| `corridor.toggle` | On My Way | Checkout.tsx:764 | already applied (shared key) |
| `genie.you` | You | Checkout.tsx:775 | already applied (shared key) |
| `panel.genie` | Genie | Checkout.tsx:775 | already applied (shared key) |
| `genie.steps_did_one` | What Genie did · {n} step | Checkout.tsx:776 | already applied (shared key) |
| `genie.steps_did_many` | What Genie did · {n} steps | Checkout.tsx:776 | already applied (shared key) |
| `outlet.aria` | Multi-branch outlet disambiguation | Checkout.tsx:781 | already applied (shared key) |
| `outlet.which` | Which {brand} outlet? | Checkout.tsx:784 | already applied (shared key) |
| `outlet.count` | {n} matching outlets in {city} | Checkout.tsx:785 | already applied (shared key) |
| `outlet.all_miss` | All miss by +{n}m | Checkout.tsx:788 | already applied (shared key) |
| `outlet.target` | Target ≤ {n}m | Checkout.tsx:788 | already applied (shared key) |
| `outlet.detail` | {locality} · {km} km away · ~{eta} min · ★ {rating} · {n} eligible | Checkout.tsx:796 | already applied (shared key) |
| `outlet.use` | Use this outlet | Checkout.tsx:808 | already applied (shared key) |
| `locality.aria` | Wrong locality guard | Checkout.tsx:813 | already applied (shared key) |
| `locality.is_in` | {shop} is in {locality} | Checkout.tsx:815 | already applied (shared key) |
| `locality.not_found` | "{query}" not found in {locality} | Checkout.tsx:815 | already applied (shared key) |
| `locality.requested` | Requested: {locality} | Checkout.tsx:816 | already applied (shared key) |
| `locality.distance` | {km} km from {locality} · ~{eta} min delivery | Checkout.tsx:819 | already applied (shared key) |
| `locality.fence_notice` | Area-Fence active: eligible spots inside {label}. | Checkout.tsx:836 | already applied (shared key) |
| `locality.eligible_inside` | Eligible spots inside {locality}: | Checkout.tsx:842 | already applied (shared key) |
| `genie.local_mode` | Local filter mode active — Genie updates targets & checks verified catalogue matches; connect a model key for open-ended chat. | Checkout.tsx:858 | already applied (shared key) |
| `rescue.aria` | Voice disambiguation rescue | Checkout.tsx:860 | already applied (shared key) |
| `rescue.heard` | Voice heard “{heard}” · Did you mean? | Checkout.tsx:862 | already applied (shared key) |
| `rescue.try` | Try {n}/2 | Checkout.tsx:863 | already applied (shared key) |
| `rescue.yes_use` | Yes, use {name} | Checkout.tsx:878 | already applied (shared key) |
| `rescue.pick_on_map` | Pick on Map | Checkout.tsx:882 | already applied (shared key) |
| `rescue.type_instead` | Type instead | Checkout.tsx:889 | already applied (shared key) |
| `rescue.ambiguous` | Voice stayed ambiguous after 2 tries — tap a match above or type directly below. (Awaaz clear nahi aayi — neeche type karein.) | Checkout.tsx:892 | already applied (shared key) |
| `fence.pin_applied` | Map pin applied as Area-Fence (2.5 km). | Checkout.tsx:908 | already applied (shared key) |
| `lang.label` | Language | Checkout.tsx:914, Checkout.tsx:915 | already applied (shared key) |
| `lang.label` | Language | Checkout.tsx:914, Checkout.tsx:915 | already applied (shared key) |
| `genie.lang_auto_full` | Auto (English / Hinglish / Indic script) | Checkout.tsx:916 | already applied (shared key) |
| `genie.mic_stop_aria` | Stop voice input | Checkout.tsx:922 | already applied (shared key) |
| `genie.mic_start_aria` | Start voice input | Checkout.tsx:922 | already applied (shared key) |
| `genie.stop_listening` | Stop listening | Checkout.tsx:925 | already applied (shared key) |
| `genie.voice_input` | Voice input | Checkout.tsx:925 | already applied (shared key) |
| `genie.unmute_voice` | Unmute voice | Checkout.tsx:928 | already applied (shared key) |
| `genie.mute_voice` | Mute voice | Checkout.tsx:928 | already applied (shared key) |
| `genie.stop_speaking` | Stop speaking | Checkout.tsx:930 | already applied (shared key) |
| `genie.recording` | Recording… | Checkout.tsx:931 | already applied (shared key) |
| `genie.ask` | Ask Genie | Checkout.tsx:933 | already applied (shared key) |
| `genie.placeholder` | What would you like to eat? | Checkout.tsx:933 | already applied (shared key) |
| `correction.aria` | Voice transcript suggestions | Checkout.tsx:934 | already applied (shared key) |
| `correction.did_you_mean` | Did you mean {canonical} instead of “{raw}”? | Checkout.tsx:936 | already applied (shared key) |
| `correction.use` | Use {canonical} | Checkout.tsx:942 | already applied (shared key) |
| `correction.keep` | Keep “{raw}” | Checkout.tsx:944 | already applied (shared key) |
| `genie.voice_check` | Voice check: {summary} | Checkout.tsx:949 | already applied (shared key) |
| `genie.bhashini_active` | Bhashini Indic translation active. | Checkout.tsx:952 | already applied (shared key) |
| `genie.privacy_note` | Keep addresses and payment details out of chat. | Checkout.tsx:952 | already applied (shared key) |
| `common.send` | Send | Checkout.tsx:954 | already applied (shared key) |
| `common.stop` | Stop | Checkout.tsx:955 | already applied (shared key) |
| `genie.steps_doing` | What Genie is doing | Checkout.tsx:960 | already applied (shared key) |
| `genie.steps_did` | What Genie did | Checkout.tsx:960 | already applied (shared key) |
| `genie.steps_note` | Each step is a real tool call on the server. The model proposes; the server checks every rule. | Checkout.tsx:963 | already applied (shared key) |
| `workflow.aria` | Pending workflow | Checkout.tsx:966 | already applied (shared key) |
| `workflow.cross_city` | Empty your {from} basket and deliver in {to}? | Checkout.tsx:969 | already applied (shared key) |
| `workflow.change_diet` | Change diet from {from} to {to} | Checkout.tsx:970 | already applied (shared key) |
| `workflow.raise_budget` | Raise saved budget from ₹{from} to ₹{to} | Checkout.tsx:971 | already applied (shared key) |
| `workflow.remove_allergies` | Remove {items} from allergies | Checkout.tsx:972 | already applied (shared key) |
| `workflow.nothing_changed` | Nothing has changed yet. This loosens a safeguard, so Genie waits for your yes. | Checkout.tsx:973 | already applied (shared key) |
| `workflow.yes_change` | Yes, change it | Checkout.tsx:975 | already applied (shared key) |
| `workflow.no_keep` | No, keep it | Checkout.tsx:976 | already applied (shared key) |
| `workflow.remove_q` | Remove {list} from permanent exclusions? | Checkout.tsx:979 | already applied (shared key) |
| `workflow.stay_excluded` | These stay excluded until you confirm. | Checkout.tsx:980 | already applied (shared key) |
| `workflow.confirm_removal` | Confirm Allergy Removal | Checkout.tsx:981 | already applied (shared key) |
| `workflow.recipients_ready` | {done} of {total} recipients ready | Checkout.tsx:983 | already applied (shared key) |
| `workflow.review_details` | Review details | Checkout.tsx:983 | already applied (shared key) |
| `workflow.check` | Check {fields} | Checkout.tsx:985 | already applied (shared key) |
| `workflow.nickname_for` | Nickname for {name} | Checkout.tsx:989 | already applied (shared key) |
| `workflow.save_nickname` | Save Nickname | Checkout.tsx:990 | already applied (shared key) |
| `workflow.confirm_autofix` | Confirm Auto-Fix | Checkout.tsx:992 | already applied (shared key) |
| `workflow.proceed_one` | Proceed with {n} Friend | Checkout.tsx:993 | already applied (shared key) |
| `workflow.proceed_other` | Proceed with {n} Friends | Checkout.tsx:993 | already applied (shared key) |
| `workflow.add_remaining` | Add Remaining | Checkout.tsx:994 | already applied (shared key) |
| `common.undo` | Undo | Checkout.tsx:995 | already applied (shared key) |
| `workflow.cancel` | Cancel Workflow | Checkout.tsx:998 | already applied (shared key) |
| `habit.aria` | Habit confirmation | Checkout.tsx:1000 | already applied (shared key) |
| `habit.save_q` | Save preference for “{term}”? | Checkout.tsx:1002 | already applied (shared key) |
| `habit.excluded` | Excluded {n}× | Checkout.tsx:1003 | already applied (shared key) |
| `habit.guards` | ML / Semantic engine guards dishes like: {list} | Checkout.tsx:1006 | already applied (shared key) |
| `habit.saved_allergy` | Saved "{term}" as a permanent allergy with ML + semantic guard. | Checkout.tsx:1012 | already applied (shared key) |
| `habit.save_allergy` | Save as Allergy (Always Block) | Checkout.tsx:1013 | already applied (shared key) |
| `habit.saved_dislike` | Saved "{term}" as a toggleable dietary dislike. | Checkout.tsx:1017 | already applied (shared key) |
| `habit.save_dislike` | Save as Dietary Dislike (Toggleable) | Checkout.tsx:1018 | already applied (shared key) |
| `common.not_now` | Not now | Checkout.tsx:1023 | already applied (shared key) |
| `switch.aria` | Cross-city recipient switch | Checkout.tsx:1026 | already applied (shared key) |
| `switch.order_in_q` | Order for someone in {city}? | Checkout.tsx:1028 | already applied (shared key) |
| `switch.active` | Active: {city} | Checkout.tsx:1029 | already applied (shared key) |
| `recip.order_for` | Order for {name} | Checkout.tsx:1037 | already applied (shared key) |
| `switch.one_time` | Order for someone in {city} (this order only) | Checkout.tsx:1042 | already applied (shared key) |
| `switch.stay_in` | Stay in {city} | Checkout.tsx:1045 | already applied (shared key) |
| `switch.done` | Switched delivery to {name} in {city}. Home profile untouched. | Checkout.tsx:1066 | already applied (shared key) |
| `switch.name` | Name | Checkout.tsx:1069 | already applied (shared key) |
| `switch.name_placeholder` | e.g. Aarav | Checkout.tsx:1069 | already applied (shared key) |
| `switch.tag` | Tag | Checkout.tsx:1070 | already applied (shared key) |
| `switch.rel_aria` | Recipient relationship | Checkout.tsx:1071 | already applied (shared key) |
| `switch.address_in` | Address in {city} | Checkout.tsx:1089 | already applied (shared key) |
| `recip.address_placeholder` | Street / landmark | Checkout.tsx:1089 | already applied (shared key) |
| `common.lat` | Lat | Checkout.tsx:1091 | already applied (shared key) |
| `common.lng` | Lng | Checkout.tsx:1092 | already applied (shared key) |
| `switch.use_recipient_prefs` | Use recipient diet and additional allergies | Checkout.tsx:1094 | already applied (shared key) |
| `switch.recipient_diet` | Recipient diet | Checkout.tsx:1096 | already applied (shared key) |
| `switch.diet_aria` | One-time recipient diet | Checkout.tsx:1097 | already applied (shared key) |
| `switch.same_diet` | Same as my diet | Checkout.tsx:1098 | already applied (shared key) |
| `recip.allergens` | Recipient allergens | Checkout.tsx:1100 | already applied (shared key) |
| `switch.clear_existing` | Clear existing {from} basket ({n} items) to switch to {to} | Checkout.tsx:1105 | already applied (shared key) |
| `switch.submit` | Switch delivery to {city} | Checkout.tsx:1106 | already applied (shared key) |
| `review.second` | Second approval | Checkout.tsx:1111 | already applied (shared key) |
| `review.swap` | Proposed swap | Checkout.tsx:1111 | already applied (shared key) |
| `review.title` | Review your order | Checkout.tsx:1111 | already applied (shared key) |
| `review.before_swap` | Current basket before the proposed swap | Checkout.tsx:1113 | already applied (shared key) |
| `review.custom_note` | Custom exclusions ({list}): catalogue checks dish/kitchen names only; cross-contact unverified. | Checkout.tsx:1116 | already applied (shared key) |
| `pay.legend` | Payment mode · simulated, no money moves | Checkout.tsx:1119 | already applied (shared key) |
| `review.expires` | Expires at {time} IST · Simulation only · No payment | Checkout.tsx:1123 | already applied (shared key) |
| `review.above_2000` | Above ₹2,000. Two separate approvals are required. | Checkout.tsx:1124 | already applied (shared key) |
| `review.accept_swap` | Accept swap and review | Checkout.tsx:1127 | already applied (shared key) |
| `review.confirm_again` | Confirm again | Checkout.tsx:1127 | already applied (shared key) |
| `review.approve` | Approve | Checkout.tsx:1127 | already applied (shared key) |
| `review.decline` | Decline | Checkout.tsx:1128 | already applied (shared key) |
| `review.expired` | Review expired or basket changed. Check the current total and arrival time. | Checkout.tsx:1131 | already applied (shared key) |
| `review.preview` | Preview simulated order | Checkout.tsx:1133 | already applied (shared key) |
| `review.manage_one` | Manage cart · {n} line | Checkout.tsx:1136 | already applied (shared key) |
| `review.manage_other` | Manage cart · {n} lines | Checkout.tsx:1136 | already applied (shared key) |
| `review.remove_line` | Remove {id} | Checkout.tsx:1138 | already applied (shared key) |
| `cart.clear` | Clear cart | Checkout.tsx:1139 | already applied (shared key) |

## CityKitchensMap.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `citymap.finding` | Finding city kitchens… | CityKitchensMap.tsx:28 | already applied (shared key) |
| `citymap.reference` | Active reference pin | CityKitchensMap.tsx:43 | already applied (shared key) |
| `citymap.reference` | Active reference pin | CityKitchensMap.tsx:43 | already applied (shared key) |
| `citymap.closed` | Closed | CityKitchensMap.tsx:52 | already applied (shared key) |
| `unit.km` | {n} km | CityKitchensMap.tsx:55 | already applied (shared key) |
| `unit.min` | {n} min | CityKitchensMap.tsx:56 | already applied (shared key) |
| `citymap.open_menu` | Open Menu | CityKitchensMap.tsx:58 | already applied (shared key) |
| `citymap.status` | {n} kitchens · Ring marks your reference. Grey pins are closed. Times use the shortest prep at each kitchen. | CityKitchensMap.tsx:71 | already applied (shared key) |
| `citymap.unavailable` | Map unavailable. | CityKitchensMap.tsx:73 | already applied (shared key) |
| `citymap.aria` | City kitchens | CityKitchensMap.tsx:76 | already applied (shared key) |
| `citymap.retry` | Retry | CityKitchensMap.tsx:77 | already applied (shared key) |

## CorridorPanel.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `corridor.gps_unavailable` | Browser GPS unavailable — enter an area name or choose a saved spot. | CorridorPanel.tsx:45 | already applied (shared key) |
| `corridor.gps_denied` | Location permission denied or unavailable — enter an area name or pick a saved spot. | CorridorPanel.tsx:69 | already applied (shared key) |
| `corridor.need_start` | Choose a start area, GPS pin, or saved spot first. | CorridorPanel.tsx:86 | already applied (shared key) |
| `corridor.route_failed` | Could not compute corridor route. | CorridorPanel.tsx:102 | already applied (shared key) |
| `corridor.aria` | On My Way Home corridor search | CorridorPanel.tsx:112 | already applied (shared key) |
| `corridor.title` | On My Way · Route Search | CorridorPanel.tsx:116 | already applied (shared key) |
| `corridor.start_label` | Start point (Search, GPS, or Saved Spot) | CorridorPanel.tsx:124 | already applied (shared key) |
| `corridor.start_placeholder` | e.g. Indiranagar or {spot} | CorridorPanel.tsx:127 | already applied (shared key) |
| `corridor.area_landmark` | area / landmark | CorridorPanel.tsx:127 | already applied (shared key) |
| `corridor.locating` | Locating… | CorridorPanel.tsx:139 | already applied (shared key) |
| `corridor.gps_start` | GPS Start | CorridorPanel.tsx:139 | already applied (shared key) |
| `corridor.saved_spot_aria` | Start from saved spot | CorridorPanel.tsx:144 | already applied (shared key) |
| `corridor.saved_spot_placeholder` | Or pick saved spot… | CorridorPanel.tsx:146 | already applied (shared key) |
| `corridor.destination` | Destination | CorridorPanel.tsx:168 | already applied (shared key) |
| `corridor.destination_aria` | Corridor destination | CorridorPanel.tsx:170 | already applied (shared key) |
| `corridor.home` | Home ({place}) | CorridorPanel.tsx:176 | already applied (shared key) |
| `corridor.width` | Corridor width | CorridorPanel.tsx:188, CorridorPanel.tsx:189 | already applied (shared key) |
| `corridor.width` | Corridor width | CorridorPanel.tsx:188, CorridorPanel.tsx:189 | already applied (shared key) |
| `unit.km` | {n} km | CorridorPanel.tsx:199 | already applied (shared key) |
| `corridor.finding` | Finding on-route kitchens… | CorridorPanel.tsx:208 | already applied (shared key) |
| `corridor.find` | Find kitchens on my way | CorridorPanel.tsx:208 | already applied (shared key) |
| `corridor.result_one` | {n} open kitchen ({dishes} dishes) within {km} km of {start} → {end} | CorridorPanel.tsx:224 | already applied (shared key) |
| `corridor.result_other` | {n} open kitchens ({dishes} dishes) within {km} km of {start} → {end} | CorridorPanel.tsx:225 | already applied (shared key) |
| `corridor.none` | No eligible open kitchens matched your diet, exclusions, budget, and deadline along this {km} km corridor. Try widening to 2.5 km. | CorridorPanel.tsx:248 | already applied (shared key) |
| `corridor.detour` | {km} km detour | CorridorPanel.tsx:266 | already applied (shared key) |
| `corridor.along` | {pct}% along route | CorridorPanel.tsx:267 | already applied (shared key) |
| `corridor.eta` | ~{n} min ETA | CorridorPanel.tsx:268 | already applied (shared key) |
| `corridor.inspect_menu` | Inspect menu ({n}) | CorridorPanel.tsx:287 | already applied (shared key) |

## Decisions.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `critic.title` | Glass-box critic · {passed}/{total} | Decisions.tsx:29 | already applied (shared key) |
| `critic.corrected` | corrected | Decisions.tsx:29 | already applied (shared key) |
| `critic.plan` | Plan · {summary} | Decisions.tsx:30 | already applied (shared key) |
| `critic.tools` | Tools · {list} | Decisions.tsx:31 | already applied (shared key) |
| `critic.no_tools` | No tools used | Decisions.tsx:31 | already applied (shared key) |
| `critic.taste` | ML & Taste DNA · {state} | Decisions.tsx:32 | already applied (shared key) |
| `critic.ranking_on` | Personal ranking applied | Decisions.tsx:32 | already applied (shared key) |
| `critic.ranking_off` | No personal ranking | Decisions.tsx:32 | already applied (shared key) |
| `critic.slack` | Time remaining after arrival · {n} min | Decisions.tsx:34 | already applied (shared key) |
| `critic.unverified` | Unverified ingredients · {list} | Decisions.tsx:36 | already applied (shared key) |
| `dna.title` | Your Taste DNA · {n} interactions | Decisions.tsx:51 | already applied (shared key) |
| `dna.aria` | Your Taste DNA | Decisions.tsx:53 | already applied (shared key) |
| `dna.value` | Value | Decisions.tsx:55 | already applied (shared key) |
| `dna.speed` | Speed | Decisions.tsx:55 | already applied (shared key) |
| `dna.rating` | Rating | Decisions.tsx:55 | already applied (shared key) |
| `dna.spice` | Spice | Decisions.tsx:55 | already applied (shared key) |
| `dna.timing` | Timing | Decisions.tsx:55 | already applied (shared key) |
| `whatif.title` | What if? | Decisions.tsx:73 | already applied (shared key) |
| `whatif.hint` | Change one target. Keep your dietary rules. | Decisions.tsx:73 | already applied (shared key) |
| `whatif.avg` | {rating} ★ average · {n} min | Decisions.tsx:85 | already applied (shared key) |
| `whatif.total` | ₹{total} total | Decisions.tsx:89 | already applied (shared key) |
| `whatif.left` | ₹{amount} left | Decisions.tsx:89 | already applied (shared key) |
| `whatif.clear_first` | Clear your current cart before loading a proposal. | Decisions.tsx:91 | already applied (shared key) |
| `whatif.load_squad` | Approve & Load Squad Basket | Decisions.tsx:94 | already applied (shared key) |
| `whatif.add_combo` | Add Combo to Cart | Decisions.tsx:94 | already applied (shared key) |
| `meal.title` | Build a meal · ₹{budget} limit | Decisions.tsx:102 | already applied (shared key) |
| `meal.size1` | Single Hearty Dish | Decisions.tsx:105 | already applied (shared key) |
| `meal.size2` | 2-Item Combo | Decisions.tsx:105 | already applied (shared key) |
| `meal.size3` | 3-Item Combo | Decisions.tsx:105 | already applied (shared key) |
| `meal.size4` | 4-Item Feast Combo | Decisions.tsx:105 | already applied (shared key) |
| `meal.from` | From ₹{price} · up to {rating}★ | Decisions.tsx:106 | already applied (shared key) |
| `meal.try_more` | What if? Try +₹{amount} for this meal | Decisions.tsx:107 | already applied (shared key) |
| `meal.none` | No verified combination fits. Check your limits or try a different size. | Decisions.tsx:111 | already applied (shared key) |
| `squad.toggle` | Squad Feast | Decisions.tsx:131 | already applied (shared key) |
| `squad.title` | One kitchen for everyone | Decisions.tsx:132 | already applied (shared key) |
| `squad.paste` | Paste WhatsApp chat | Decisions.tsx:133 | already applied (shared key) |
| `squad.max_six` | Choose up to six diners. | Decisions.tsx:137 | already applied (shared key) |
| `squad.need_name` | Use a name and a preference for each diner. | Decisions.tsx:137 | already applied (shared key) |
| `squad.review_paste` | Review paste | Decisions.tsx:139 | already applied (shared key) |
| `squad.diner` | Diner {n} | Decisions.tsx:143 | already applied (shared key) |
| `squad.diet_aria` | Diet for diner {n} | Decisions.tsx:144 | already applied (shared key) |
| `diet.nonveg` | All diets | Decisions.tsx:145 | already applied (shared key) |
| `squad.preferences` | Preferences | Decisions.tsx:146 | already applied (shared key) |
| `squad.field_csv` | {field} · comma separated | Decisions.tsx:147 | already applied (shared key) |
| `squad.max_share` | Max share ₹ | Decisions.tsx:149 | already applied (shared key) |
| `squad.remove_diner` | Remove diner | Decisions.tsx:150 | already applied (shared key) |
| `squad.add_diner` | Add diner | Decisions.tsx:152 | already applied (shared key) |
| `squad.group_budget` | Group budget ₹ | Decisions.tsx:153 | already applied (shared key) |
| `squad.find` | Find a shared kitchen | Decisions.tsx:157 | already applied (shared key) |

## EtaBadge.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `eta.tier.high_risk` | High risk | EtaBadge.tsx:43 | already applied (shared key) |
| `eta.tier.tight` | Tight margin | EtaBadge.tsx:43 | already applied (shared key) |
| `eta.tier.safe` | High confidence | EtaBadge.tsx:43 | already applied (shared key) |
| `eta.range_title` | {low}–{high} min conformal range (±{u} min) | EtaBadge.tsx:44 | already applied (shared key) |
| `eta.prob_title` | {pct}% on-time probability ({tier}) | EtaBadge.tsx:45 | already applied (shared key) |
| `eta.on_time` | {pct}% on-time | EtaBadge.tsx:56, EtaBadge.tsx:88, EtaBadge.tsx:106 | already applied (shared key) |
| `eta.advisory_aria` | Tight-margin deadline confidence advisory | EtaBadge.tsx:80 | already applied (shared key) |
| `eta.advisory_title` | Deadline Confidence Advisory | EtaBadge.tsx:85 | already applied (shared key) |
| `eta.on_time` | {pct}% on-time | EtaBadge.tsx:56, EtaBadge.tsx:88, EtaBadge.tsx:106 | already applied (shared key) |
| `eta.options` | Higher-confidence (≥85%) options fitting your active rules: | EtaBadge.tsx:94 | already applied (shared key) |
| `eta.on_time` | {pct}% on-time | EtaBadge.tsx:56, EtaBadge.tsx:88, EtaBadge.tsx:106 | already applied (shared key) |
| `eta.unlock_first_title` | Unlock pinned cart items before switching. | EtaBadge.tsx:113 | already applied (shared key) |
| `eta.swap_to` | Swap to {dish} | EtaBadge.tsx:113 | already applied (shared key) |
| `eta.swap_safer` | Swap to safer dish | EtaBadge.tsx:117 | already applied (shared key) |
| `eta.unlock_first` | Unlock locked basket items first to apply a safer swap. | EtaBadge.tsx:123 | already applied (shared key) |

## GenieStage.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `stage.status.dormant` | Genie is resting | GenieStage.tsx:196 | already applied in the component |
| `stage.status.wake` | Say “Hey Genie” | GenieStage.tsx:197 | already applied in the component |
| `stage.status.awake` | Listening… | GenieStage.tsx:198 | already applied in the component |
| `stage.status.thinking` | Thinking… | GenieStage.tsx:199 | already applied in the component |
| `stage.status.speaking` | Speaking… | GenieStage.tsx:200 | already applied in the component |
| `stage.status.shield` | Privacy shield · microphone paused | GenieStage.tsx:201 | already applied in the component |
| `stage.orb.start` | Tap Genie to start | GenieStage.tsx:204 | already applied in the component |
| `stage.orb.stop` | Tap Genie to stop listening | GenieStage.tsx:205, GenieStage.tsx:206 | already applied in the component |
| `stage.orb.stop` | Tap Genie to stop listening | GenieStage.tsx:205, GenieStage.tsx:206 | already applied in the component |
| `stage.orb.interrupt` | Tap Genie to interrupt | GenieStage.tsx:207, GenieStage.tsx:208 | already applied in the component |
| `stage.orb.interrupt` | Tap Genie to interrupt | GenieStage.tsx:207, GenieStage.tsx:208 | already applied in the component |
| `stage.orb.shield` | Nothing is being heard | GenieStage.tsx:209 | already applied in the component |
| `stage.steps.instant` | under 0.1 s | GenieStage.tsx:227 | already applied in the component |
| `stage.steps.seconds` | {n} s | GenieStage.tsx:228 | already applied in the component |
| `stage.title` | Genie voice mode | GenieStage.tsx:236 | already applied in the component |
| `stage.mode` | Voice mode | GenieStage.tsx:260 | already applied in the component |
| `stage.minimize.aria` | Minimise voice mode. Genie keeps listening | GenieStage.tsx:263, GenieStage.tsx:369 | already applied in the component |
| `stage.minimize` | Minimise | GenieStage.tsx:264, GenieStage.tsx:371 | already applied in the component |
| `stage.you` | You | GenieStage.tsx:282 | already applied in the component |
| `stage.genie` | Genie | GenieStage.tsx:288 | already applied in the component |
| `stage.steps.title` | What Genie is doing | GenieStage.tsx:299, GenieStage.tsx:300 | already applied in the component |
| `stage.steps.title` | What Genie is doing | GenieStage.tsx:299, GenieStage.tsx:300 | already applied in the component |
| `stage.steps.earlier_one` | 1 earlier step done | GenieStage.tsx:304 | already applied in the component |
| `stage.steps.earlier` | {n} earlier steps done | GenieStage.tsx:305 | already applied in the component |
| `stage.steps.running` | In progress | GenieStage.tsx:320 | already applied in the component |
| `stage.steps.done` | Done | GenieStage.tsx:321 | already applied in the component |
| `stage.steps.error` | Did not work | GenieStage.tsx:322 | already applied in the component |
| `stage.type.placeholder` | Or type to Genie… | GenieStage.tsx:339 | already applied in the component |
| `stage.type.aria` | Type a message to Genie | GenieStage.tsx:340 | already applied in the component |
| `stage.type.send` | Send to Genie | GenieStage.tsx:343 | already applied in the component |
| `stage.mute.aria` | Mute Genie’s voice | GenieStage.tsx:350 | already applied in the component |
| `stage.muted` | Muted | GenieStage.tsx:352 | already applied in the component |
| `stage.mute` | Mute | GenieStage.tsx:352 | already applied in the component |
| `stage.lang.aria` | Listening language: {lang}. Change language | GenieStage.tsx:355 | already applied in the component |
| `stage.lang` | Language | GenieStage.tsx:360 | already applied in the component |
| `stage.focus.aria` | Voice focus: ignore quieter, far-away voices | GenieStage.tsx:363 | already applied in the component |
| `stage.focus.hint` | Voice focus follows the loudest, closest voice and ignores quieter ones. It works on loudness; it does not recognise who is speaking. | GenieStage.tsx:364 | already applied in the component |
| `stage.focus` | Voice focus | GenieStage.tsx:366 | already applied in the component |
| `stage.minimize.aria` | Minimise voice mode. Genie keeps listening | GenieStage.tsx:263, GenieStage.tsx:369 | already applied in the component |
| `stage.minimize` | Minimise | GenieStage.tsx:264, GenieStage.tsx:371 | already applied in the component |
| `stage.stop.aria` | Turn the voice assistant off | GenieStage.tsx:374 | already applied in the component |
| `stage.stop` | Turn off | GenieStage.tsx:376 | already applied in the component |

## Guardian.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `guardian.save` | save ₹{amount} | Guardian.tsx:18 | already applied (shared key) |
| `guardian.same_price` | same ₹{amount} | Guardian.tsx:18 | already applied (shared key) |
| `guardian.faster` | {n} min faster | Guardian.tsx:19 | already applied (shared key) |
| `guardian.slower` | {n} min slower | Guardian.tsx:19 | already applied (shared key) |
| `guardian.same_eta` | same ETA | Guardian.tsx:19 | already applied (shared key) |
| `guardian.one_change` | One change · {money} · {mins} | Guardian.tsx:20 | already applied (shared key) |
| `error.eta_check` | Unable to check the latest ETA. | Guardian.tsx:37 | already applied (shared key) |
| `error.unlock_before_switch` | Unlock pinned cart items before switching kitchens. | Guardian.tsx:63 | already applied (shared key) |
| `guardian.title` | Deadline Guardian · {value} | Guardian.tsx:82 | already applied (shared key) |
| `chip.time_ist` | {time} IST | Guardian.tsx:82 | already applied (shared key) |
| `guardian.set_target` | Set a target | Guardian.tsx:82 | already applied (shared key) |
| `guardian.arrive_by` | Arrive by · IST | Guardian.tsx:90 | already applied (shared key) |
| `guardian.cart_cap` | Cart cap ₹ | Guardian.tsx:91 | already applied (shared key) |
| `guardian.max_minutes` | Max minutes | Guardian.tsx:92 | already applied (shared key) |
| `guardian.apply` | Apply targets | Guardian.tsx:93 | already applied (shared key) |
| `guardian.note` | Pin a line with the lock to keep it. Clear a target field to remove that target. Saved restrictions still apply. | Guardian.tsx:95 | already applied (shared key) |
| `guardian.recheck` | Recheck | Guardian.tsx:97 | already applied (shared key) |
| `guardian.arrival` | Estimated arrival {time} IST | Guardian.tsx:98 | already applied (shared key) |
| `guardian.latest_checkout` | Latest checkout {time} IST | Guardian.tsx:98 | already applied (shared key) |
| `guardian.no_swap` | No matching one-item change. Check your targets or another kitchen. | Guardian.tsx:106 | already applied (shared key) |
| `guardian.allergens_portion` | Listed allergens · {list}. Portion label may change. | Guardian.tsx:110 | already applied (shared key) |
| `kitchen.none_listed` | none listed | Guardian.tsx:110 | already applied (shared key) |
| `guardian.new_basket` | New basket ₹{total} · {n} min | Guardian.tsx:111 | already applied (shared key) |
| `guardian.accept` | Accept and review | Guardian.tsx:112 | already applied (shared key) |
| `guardian.keep` | Keep original | Guardian.tsx:113 | already applied (shared key) |
| `guardian.other_options` | Other compatible options ({n}) | Guardian.tsx:114 | already applied (shared key) |
| `unit.min` | {n} min | Guardian.tsx:118 | already applied (shared key) |
| `guardian.choose` | Choose {id} | Guardian.tsx:119 | already applied (shared key) |

## Hero.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `nav.home_aria` | Twiggy Genie home | Hero.tsx:78 | already applied (shared key) |
| `nav.main_aria` | Main | Hero.tsx:84 | already applied (shared key) |
| `nav.home` | Home | Hero.tsx:86 | already applied (shared key) |
| `nav.explore` | Explore | Hero.tsx:89 | already applied (shared key) |
| `nav.how` | How it works | Hero.tsx:91, Hero.tsx:368 | already applied (shared key) |
| `nav.city` | City | Hero.tsx:98 | already applied (shared key) |
| `motion.enable` | Enable motion | Hero.tsx:109, Hero.tsx:110 | already applied (shared key) |
| `motion.pause` | Pause motion | Hero.tsx:109, Hero.tsx:110 | already applied (shared key) |
| `motion.enable` | Enable motion | Hero.tsx:109, Hero.tsx:110 | already applied (shared key) |
| `motion.pause` | Pause motion | Hero.tsx:109, Hero.tsx:110 | already applied (shared key) |
| `hero.scene_aria` | Discover Twiggy Genie | Hero.tsx:288 | already applied (shared key) |
| `hero.ask_placeholder` | Ask Genie for meals, budget, diet or deadline… | Hero.tsx:335 | already applied (shared key) |
| `hero.ask_aria` | Hero Ask Genie prompt | Hero.tsx:336 | already applied (shared key) |
| `hero.mic_stop_aria` | Stop voice prompt | Hero.tsx:341 | already applied (shared key) |
| `hero.mic_aria` | Voice prompt | Hero.tsx:341 | already applied (shared key) |
| `hero.mic_stop_title` | Stop recording | Hero.tsx:344 | already applied (shared key) |
| `hero.mic_title` | Speak to Genie | Hero.tsx:344 | already applied (shared key) |
| `genie.ask` | Ask Genie | Hero.tsx:349 | already applied (shared key) |
| `hero.listening` | Listening… speak your meal request | Hero.tsx:354 | already applied (shared key) |
| `hero.explore_menus` | Explore menus | Hero.tsx:365 | already applied (shared key) |
| `nav.how` | How it works | Hero.tsx:91, Hero.tsx:368 | already applied (shared key) |
| `hero.see_menu` | See the menu | Hero.tsx:543 | already applied (shared key) |

## HowItWorks.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `how.note_sim` | Delivery and payment are simulated: no real money moves and no courier is dispatched. | HowItWorks.tsx:119 | already applied in the component |
| `how.note_allergen` | Allergen labels come from the sample data. Kitchen cross-contact is unknown. | HowItWorks.tsx:120 | already applied in the component |
| `how.note_voice` | Voice needs Chrome or Edge on a computer. | HowItWorks.tsx:121 | already applied in the component |
| `how.browse` | Browse dishes | HowItWorks.tsx:124 | already applied in the component |
| `how.hero_label` | What Twiggy Genie is | HowItWorks.tsx:133 | already applied in the component |
| `how.hero_kicker` | An AI agent with guardrails | HowItWorks.tsx:136 | already applied in the component |
| `how.hero_a` | Tell Genie what you feel like eating, by typing or by voice. It finds the food and builds your cart with eight MCP tools, while | HowItWorks.tsx:139 | already applied in the component |
| `how.hero_b` | server code, not the model, | HowItWorks.tsx:140 | already applied in the component |
| `how.hero_c` | enforces your diet, allergens and budget. Nothing is ordered until you say yes. | HowItWorks.tsx:141 | already applied in the component |
| `how.stat_tools` | MCP tools | HowItWorks.tsx:145 | already applied in the component |
| `how.stat_approvals` | approvals above ₹2,000 | HowItWorks.tsx:148 | already applied in the component |
| `how.stat_orders` | orders without your yes | HowItWorks.tsx:151 | already applied in the component |
| `how.n1_title` | You | HowItWorks.tsx:186 | already applied in the component |
| `how.n2_title` | Genie agent | HowItWorks.tsx:187 | already applied in the component |
| `how.n3_title` | 8 MCP tools | HowItWorks.tsx:188 | already applied in the component |
| `how.n4_title` | Guardrails in code | HowItWorks.tsx:189 | already applied in the component |
| `how.n5_title` | Confirmation id | HowItWorks.tsx:190 | already applied in the component |
| `how.n6_title` | Delivery tracking | HowItWorks.tsx:191 | already applied in the component |
| `how.n1_sub` | Type or speak | HowItWorks.tsx:194 | already applied in the component |
| `how.n2_sub` | The model plans, code decides | HowItWorks.tsx:195 | already applied in the component |
| `how.n3_sub` | Search, menu, cart, order | HowItWorks.tsx:196 | already applied in the component |
| `how.n4_sub` | Diet, allergens, budget | HowItWorks.tsx:197 | already applied in the component |
| `how.n5_sub` | Preview, your yes, then place | HowItWorks.tsx:198 | already applied in the component |
| `how.n6_sub` | Simulated, stage by stage | HowItWorks.tsx:199 | already applied in the component |
| `how.flow_title_a` | One request, | HowItWorks.tsx:314 | already applied in the component |
| `how.flow_title_b` | start to finish | HowItWorks.tsx:314 | already applied in the component |
| `how.prev` | Previous step | HowItWorks.tsx:322 | already applied in the component |
| `how.still` | Motion is off. Step through with the arrows. | HowItWorks.tsx:327 | already applied in the component |
| `how.pause` | Pause | HowItWorks.tsx:331 | already applied in the component |
| `how.replay` | Replay | HowItWorks.tsx:331 | already applied in the component |
| `how.play` | Walk me through it | HowItWorks.tsx:331 | already applied in the component |
| `how.next` | Next step | HowItWorks.tsx:339 | already applied in the component |
| `how.step_of` | Step {n} of {total} | HowItWorks.tsx:343, HowItWorks.tsx:436 | already applied in the component |
| `how.example_label` | Example request | HowItWorks.tsx:377 | already applied in the component |
| `how.example_text` | “Order something spicy under ₹300 in 30 minutes, no peanuts” | HowItWorks.tsx:378 | already applied in the component |
| `how.flow_label` | Steps of one request | HowItWorks.tsx:381 | already applied in the component |
| `how.in_example` | In the example | HowItWorks.tsx:422 | already applied in the component |
| `how.flow_hint` | Pick a step, or use the arrow keys, to see what happens there. | HowItWorks.tsx:427 | already applied in the component |
| `how.step_of` | Step {n} of {total} | HowItWorks.tsx:343, HowItWorks.tsx:436 | already applied in the component |
| `how.p1_ex` | One sentence carries four limits: spicy, under ₹300, within 30 minutes, no peanuts. | HowItWorks.tsx:462 | already applied in the component |
| `how.p2_ex_budget` | total under ₹300 | HowItWorks.tsx:466 | already applied in the component |
| `how.p2_ex_eta` | ETA ≤ 30 min | HowItWorks.tsx:467 | already applied in the component |
| `how.p2_ex_spice` | spice ≥ 4 of 5 | HowItWorks.tsx:468 | already applied in the component |
| `how.p2_ex_allergen` | exclude peanut | HowItWorks.tsx:469 | already applied in the component |
| `how.p3_ex` | The typical calls for an order like this. | HowItWorks.tsx:482 | already applied in the component |
| `how.p4_ex` | A dish labelled with peanut comes back blocked as “Excluded allergen”. | HowItWorks.tsx:485 | already applied in the component |
| `how.p5_ex` | Genie shows the review card with the total and ETA, then waits. The id itself never appears in the chat. | HowItWorks.tsx:486 | already applied in the component |
| `how.p6_ex` | The order moves from PLACED to DELIVERED on a simulated clock. No courier is dispatched. | HowItWorks.tsx:487 | already applied in the component |
| `how.p1_lead` | Say it the way you would to a friend, in English, Hinglish or a mix. Type it in the Ask Genie bar, or wake the voice agent with “Hey Genie”. | HowItWorks.tsx:497 | already applied in the component |
| `how.p1_a` | Your saved diet, allergens, budget and delivery pin travel with every request. | HowItWorks.tsx:500 | already applied in the component |
| `how.p1_b` | Guests can browse menus. Ordering needs a signed-in account. | HowItWorks.tsx:501 | already applied in the component |
| `how.p2_lead` | Genie is a bounded tool-calling agent. The language model proposes the next step; server code decides what is allowed. | HowItWorks.tsx:509 | already applied in the component |
| `how.p2_a` | The server reads the limits out of your sentence. A new price replaces the old one, never above your saved budget. Loosening a diet or removing an allergy needs your yes. | HowItWorks.tsx:512 | already applied in the component |
| `how.p2_b` | The model proposes function calls from a fixed list. It cannot place an order and never calculates a price or an ETA. | HowItWorks.tsx:513 | already applied in the component |
| `how.p2_c` | If the request is unclear, Genie asks one question and changes nothing. | HowItWorks.tsx:514 | already applied in the component |
| `how.tool_search` | Open kitchens, eligible dishes | HowItWorks.tsx:521 | already applied in the component |
| `how.tool_menu` | One kitchen's full menu | HowItWorks.tsx:522 | already applied in the component |
| `how.tool_add` | Add a dish, one kitchen per cart | HowItWorks.tsx:523 | already applied in the component |
| `how.tool_view` | Lines, total and ETA | HowItWorks.tsx:524 | already applied in the component |
| `how.tool_preview` | Single-use confirmation id | HowItWorks.tsx:525 | already applied in the component |
| `how.tool_place` | Place the order with that id | HowItWorks.tsx:526 | already applied in the component |
| `how.tool_track` | Current delivery stage | HowItWorks.tsx:527 | already applied in the component |
| `how.tool_cancel` | Only before preparing starts | HowItWorks.tsx:528 | already applied in the component |
| `how.who_model` | Genie's model may call it | HowItWorks.tsx:531 | already applied in the component |
| `how.who_you` | Server calls it, only after your yes | HowItWorks.tsx:532 | already applied in the component |
| `how.who_client` | You, or your own MCP client | HowItWorks.tsx:533 | already applied in the component |
| `how.p3_lead` | Every food, price and cart fact comes from a tool call over the real /mcp endpoint, the same one outside MCP clients use. | HowItWorks.tsx:537 | already applied in the component |
| `how.g_diet` | Diet | HowItWorks.tsx:566 | already applied in the component |
| `how.g_diet_d` | A dish outside your diet is blocked. | HowItWorks.tsx:566 | already applied in the component |
| `how.g_allergen` | Allergens | HowItWorks.tsx:567 | already applied in the component |
| `how.g_allergen_d` | A labelled allergen you exclude blocks the dish. | HowItWorks.tsx:567 | already applied in the component |
| `how.g_budget` | Budget | HowItWorks.tsx:568 | already applied in the component |
| `how.g_budget_d` | Totals are computed by the server, never the model. | HowItWorks.tsx:568 | already applied in the component |
| `how.g_second` | ₹2,000 second approval | HowItWorks.tsx:569 | already applied in the component |
| `how.g_second_d` | A total above ₹2,000 needs a second, separate yes. | HowItWorks.tsx:569 | already applied in the component |
| `how.g_closed` | Closed kitchens | HowItWorks.tsx:570 | already applied in the component |
| `how.g_closed_d` | Refused when you add and again at checkout. | HowItWorks.tsx:570 | already applied in the component |
| `how.g_inject` | Injected restaurant text | HowItWorks.tsx:571 | already applied in the component |
| `how.g_inject_d` | Restaurant descriptions never reach the model. | HowItWorks.tsx:571 | already applied in the component |
| `how.p4_lead` | The rules live in server code and run on every tool call, whoever is calling: Genie, the app, or an outside MCP client. | HowItWorks.tsx:575 | already applied in the component |
| `how.p5_lead` | Ordering is three separate steps, and the model can only do the first. | HowItWorks.tsx:593 | already applied in the component |
| `how.p5_a` | Returns a confirmation id bound to your cart, prices and address. Single use, valid for 5 minutes. | HowItWorks.tsx:597 | already applied in the component |
| `how.p5_yes` | Your explicit yes | HowItWorks.tsx:600 | already applied in the component |
| `how.p5_b` | The Approve button, or exactly “yes”, “confirm” or “haan”. By voice, only “confirm order”. “Yes, but…” does not count. | HowItWorks.tsx:601 | already applied in the component |
| `how.p5_c` | Called by the server, not the model. If the cart or a price changed, the id is void and you preview again. | HowItWorks.tsx:605 | already applied in the component |
| `how.p6_lead` | After the order is placed, the Orders screen follows it through five stages. | HowItWorks.tsx:613 | already applied in the component |
| `how.p6_stages` | Order stages | HowItWorks.tsx:614 | already applied in the component |
| `how.p6_a` | Stages are computed from timestamps, so they survive a server restart. | HowItWorks.tsx:623 | already applied in the component |
| `how.p6_b` | Updates stream live to the Orders screen. | HowItWorks.tsx:624 | already applied in the component |
| `how.p6_c` | You can cancel only before PREPARING starts. | HowItWorks.tsx:625 | already applied in the component |
| `how.p6_sim` | Simulated delivery: there is no real courier and no real payment. | HowItWorks.tsx:630 | already applied in the component |
| `how.diet_nonveg` | Non-veg | HowItWorks.tsx:671 | already applied in the component |
| `how.diet_egg` | Eggetarian | HowItWorks.tsx:672 | already applied in the component |
| `how.diet_veg` | Veg | HowItWorks.tsx:673 | already applied in the component |
| `how.diet_jain` | Jain | HowItWorks.tsx:674 | already applied in the component |
| `how.al_peanut` | peanut | HowItWorks.tsx:677 | already applied in the component |
| `how.al_dairy` | dairy | HowItWorks.tsx:678 | already applied in the component |
| `how.al_gluten` | gluten | HowItWorks.tsx:679 | already applied in the component |
| `how.al_egg` | egg | HowItWorks.tsx:680 | already applied in the component |
| `how.al_soy` | soy | HowItWorks.tsx:681 | already applied in the component |
| `how.al_shellfish` | shellfish | HowItWorks.tsx:682 | already applied in the component |
| `how.r_closed` | Closed | HowItWorks.tsx:686 | already applied in the component |
| `how.r_diet` | Diet conflict | HowItWorks.tsx:687 | already applied in the component |
| `how.r_allergen` | Excluded allergen | HowItWorks.tsx:688 | already applied in the component |
| `how.r_budget` | Above profile budget | HowItWorks.tsx:689 | already applied in the component |
| `how.kind_veg` | veg | HowItWorks.tsx:691 | already applied in the component |
| `how.kind_egg` | egg | HowItWorks.tsx:691 | already applied in the component |
| `how.kind_nonveg` | non-veg | HowItWorks.tsx:691 | already applied in the component |
| `how.safe_title_a` | Safety | HowItWorks.tsx:698 | already applied in the component |
| `how.safe_title_b` | you can see | HowItWorks.tsx:698 | already applied in the component |
| `how.safe_flag` | Illustration — the real checks run on the server for every tool call | HowItWorks.tsx:702 | already applied in the component |
| `how.safe_diet` | Diet | HowItWorks.tsx:708 | already applied in the component |
| `how.safe_allergens` | Exclude allergens | HowItWorks.tsx:719 | already applied in the component |
| `how.safe_budget` | Budget per dish | HowItWorks.tsx:738 | already applied in the component |
| `how.safe_order` | Checked in this order | HowItWorks.tsx:753 | already applied in the component |
| `how.safe_tally` | {n} of {total} example dishes eligible | HowItWorks.tsx:769 | already applied in the component |
| `how.safe_sample` | Example dishes, not the live menu | HowItWorks.tsx:770 | already applied in the component |
| `how.kind_jain` | Jain-friendly | HowItWorks.tsx:781 | already applied in the component |
| `how.kind_closed` | kitchen closed | HowItWorks.tsx:783 | already applied in the component |
| `how.safe_ok` | Eligible | HowItWorks.tsx:793 | already applied in the component |
| `how.ways_title_a` | Three ways | HowItWorks.tsx:828 | already applied in the component |
| `how.ways_title_b` | to use it | HowItWorks.tsx:828 | already applied in the component |
| `how.way_chat` | Chat | HowItWorks.tsx:836 | already applied in the component |
| `how.way_chat_d` | Type what you want. Genie shows each tool step as it runs, then a review card before anything is ordered. | HowItWorks.tsx:837 | already applied in the component |
| `how.way_chat_prompt` | Show me spicy dishes under ₹300 that arrive in 30 minutes | HowItWorks.tsx:841 | already applied in the component |
| `how.way_chat_cta` | Ask Genie | HowItWorks.tsx:843 | already applied in the component |
| `how.way_voice` | Voice | HowItWorks.tsx:850 | already applied in the component |
| `how.way_voice_d` | Start the orb, say “Hey Genie”, then just talk. An order needs the exact phrase “confirm order”. Works in Chrome and Edge. | HowItWorks.tsx:851 | already applied in the component |
| `how.way_voice_cta` | Try voice | HowItWorks.tsx:854 | already applied in the component |
| `how.way_voice_hint` | Close this panel and tap the Genie orb at the bottom right. | HowItWorks.tsx:857 | already applied in the component |
| `how.way_mcp` | Any MCP client | HowItWorks.tsx:864 | already applied in the component |
| `how.way_mcp_d` | Point Claude Desktop, Cursor or MCP Inspector at the endpoint over Streamable HTTP with a bearer token. Same tools, same guardrails. | HowItWorks.tsx:865 | already applied in the component |
| `how.copied` | Copied | HowItWorks.tsx:871 | already applied in the component |
| `how.copy_failed` | Copy blocked. Select the address above | HowItWorks.tsx:873 | already applied in the component |
| `how.way_mcp_cta` | Copy MCP endpoint | HowItWorks.tsx:874 | already applied in the component |
| `how.try_1` | Order something spicy under ₹300 that arrives in 30 minutes, no peanuts | HowItWorks.tsx:886 | already applied in the component |
| `how.try_2` | Find me a Jain lunch | HowItWorks.tsx:887 | already applied in the component |
| `how.try_3` | Kuch chatpata under 200 | HowItWorks.tsx:888 | already applied in the component |
| `how.try_4` | Make it two | HowItWorks.tsx:889 | already applied in the component |
| `how.try_5` | Swap it for something less spicy | HowItWorks.tsx:890 | already applied in the component |
| `how.try_6` | Same as my last order, but ₹50 cheaper | HowItWorks.tsx:891 | already applied in the component |
| `how.try_7` | Plan a group order for 4: two veg, one Jain, one with no dairy | HowItWorks.tsx:892 | already applied in the component |
| `how.try_title_a` | Try | HowItWorks.tsx:898 | already applied in the component |
| `how.try_title_b` | these | HowItWorks.tsx:898 | already applied in the component |
| `how.try_hint` | Each one opens Genie with that request. | HowItWorks.tsx:900 | already applied in the component |
| `how.try_followup` | follow-up | HowItWorks.tsx:908 | already applied in the component |

## Kitchen.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `kitchen.art_missing` | Illustration unavailable | Kitchen.tsx:44 | already applied (shared key) |
| `kitchen.art_alt` | {dish} illustration | Kitchen.tsx:52 | already applied (shared key) |
| `kitchen.zoom_reset_aria` | Return to original size | Kitchen.tsx:123 | already applied (shared key) |
| `kitchen.magnify_aria` | Magnify dish | Kitchen.tsx:123 | already applied (shared key) |
| `kitchen.enlarge_aria` | Enlarge illustration | Kitchen.tsx:176 | already applied (shared key) |
| `kitchen.zoom_group_aria` | Image zoom | Kitchen.tsx:182 | already applied (shared key) |
| `kitchen.zoom_out` | Zoom out | Kitchen.tsx:184 | already applied (shared key) |
| `kitchen.zoom_reset` | Reset zoom | Kitchen.tsx:192 | already applied (shared key) |
| `kitchen.zoom_in` | Zoom in | Kitchen.tsx:199 | already applied (shared key) |
| `kitchen.enlarged_aria` | Enlarged dish | Kitchen.tsx:227 | already applied (shared key) |
| `kitchen.close_image` | Close image | Kitchen.tsx:241 | already applied (shared key) |
| `kitchen.listed_allergens` | Listed allergens · {list} | Kitchen.tsx:257 | already applied (shared key) |
| `kitchen.none_listed` | none listed | Kitchen.tsx:259 | already applied (shared key) |
| `kitchen.unknown` | unknown | Kitchen.tsx:260 | already applied (shared key) |
| `kitchen.no_listings` | This kitchen has no listings. | Kitchen.tsx:293 | already applied (shared key) |
| `diet.veg` | Vegetarian | Kitchen.tsx:316 | already applied (shared key) |
| `kitchen.egg` | Egg | Kitchen.tsx:318 | already applied (shared key) |
| `kitchen.nonveg` | Non-veg | Kitchen.tsx:319 | already applied (shared key) |
| `unit.min` | {n} min | Kitchen.tsx:332, Kitchen.tsx:408 | already applied (shared key) |
| `kitchen.prep_travel` | {prep} min prep + {travel} min travel | Kitchen.tsx:340 | already applied (shared key) |
| `kitchen.prev_dish` | Previous dish | Kitchen.tsx:353 | already applied (shared key) |
| `kitchen.next_dish` | Next dish | Kitchen.tsx:365 | already applied (shared key) |
| `kitchen.full_menu` | Full menu | Kitchen.tsx:380, Kitchen.tsx:386 | already applied (shared key) |
| `kitchen.full_menu` | Full menu | Kitchen.tsx:380, Kitchen.tsx:386 | already applied (shared key) |
| `kitchen.listings` | {n} listings | Kitchen.tsx:386 | already applied (shared key) |
| `kitchen.menu_note` | Select a dish to inspect it. Illustrations represent the dish, not the exact serving. Diet, allergen and budget conflicts are marked. Search, spice and ETA filters apply only to the results. | Kitchen.tsx:389 | already applied (shared key) |
| `common.spice_level` | Spice {n}/5 | Kitchen.tsx:408 | already applied (shared key) |
| `unit.min` | {n} min | Kitchen.tsx:332, Kitchen.tsx:408 | already applied (shared key) |

## MapLocationPicker.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `map.outside_dist` | ({km} km from {city}) | MapLocationPicker.tsx:159 | already applied (shared key) |
| `map.outside` | Outside our 6 serviceable cities{dist} — choose a pin in Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, or Pune, or use a city demo pin. | MapLocationPicker.tsx:161 | already applied (shared key) |
| `map.geocoder_offline` | Map geocoder temporarily offline — coordinates updated locally. | MapLocationPicker.tsx:179 | already applied (shared key) |
| `map.looking_up` | Looking up address for dropped pin… | MapLocationPicker.tsx:187 | already applied (shared key) |
| `map.resolve_failed` | Could not resolve dropped pin. | MapLocationPicker.tsx:192 | already applied (shared key) |
| `map.offline` | Offline — coordinates updated locally. | MapLocationPicker.tsx:197 | already applied (shared key) |
| `map.start` | Start: {label} | MapLocationPicker.tsx:334 | already applied (shared key) |
| `map.destination` | Destination: {label} | MapLocationPicker.tsx:344 | already applied (shared key) |
| `map.stop_tooltip` | {name} · {km} km detour · {pct}% · {eta} min | MapLocationPicker.tsx:355 | already applied (shared key) |
| `map.gps_unavailable` | Browser GPS unavailable here — search an address or drop a pin on the map. | MapLocationPicker.tsx:413 | already applied (shared key) |
| `map.gps_requesting` | Requesting browser GPS fix… | MapLocationPicker.tsx:417 | already applied (shared key) |
| `map.gps_denied` | Location permission denied — search an area or click directly on the map. | MapLocationPicker.tsx:427 | already applied (shared key) |
| `map.gps_no_signal` | GPS signal unavailable — search a landmark or drag the pin manually. | MapLocationPicker.tsx:428 | already applied (shared key) |
| `map.parsing` | Parsing link or coordinates… | MapLocationPicker.tsx:439 | already applied (shared key) |
| `map.invalid_link` | Invalid map link or coordinates. | MapLocationPicker.tsx:448 | already applied (shared key) |
| `map.parse_failed` | Could not parse map link right now. | MapLocationPicker.tsx:455 | already applied (shared key) |
| `map.spot_saved` | Saved spot "{name}" for quick chat & map selection. | MapLocationPicker.tsx:468 | already applied (shared key) |
| `map.spot_save_failed` | Could not save spot. | MapLocationPicker.tsx:470 | already applied (shared key) |
| `map.search_label` | Search area, street, or landmark | MapLocationPicker.tsx:481 | already applied (shared key) |
| `map.search_near` | Search near {address}… | MapLocationPicker.tsx:491 | already applied (shared key) |
| `map.search_placeholder` | e.g. Indiranagar, Koramangala, Bandra | MapLocationPicker.tsx:491 | already applied (shared key) |
| `map.suggest_aria` | Matching delivery locations | MapLocationPicker.tsx:518 | already applied (shared key) |
| `map.serviceable` | {city} · serviceable | MapLocationPicker.tsx:536 | already applied (shared key) |
| `map.outside_short` | Outside 6 cities | MapLocationPicker.tsx:537 | already applied (shared key) |
| `map.nearest` | (nearest: {city}) | MapLocationPicker.tsx:537 | already applied (shared key) |
| `map.corridor_aria` | Corridor route map | MapLocationPicker.tsx:551 | already applied (shared key) |
| `map.fence_aria` | Area fence map | MapLocationPicker.tsx:551 | already applied (shared key) |
| `map.pin_aria` | Interactive delivery pin map | MapLocationPicker.tsx:551 | already applied (shared key) |
| `map.title_google` | Interactive map (Google Maps key detected) | MapLocationPicker.tsx:552 | already applied (shared key) |
| `map.title` | Interactive pin picker | MapLocationPicker.tsx:552 | already applied (shared key) |
| `map.use_location` | Use my current location | MapLocationPicker.tsx:559 | already applied (shared key) |
| `map.paste_link` | Paste Maps link / coords | MapLocationPicker.tsx:562 | already applied (shared key) |
| `common.searching` | Searching… | MapLocationPicker.tsx:564 | already applied (shared key) |
| `map.link_aria` | Google Maps link or coordinates | MapLocationPicker.tsx:571 | already applied (shared key) |
| `map.link_placeholder` | Paste Maps URL or 12.9716, 77.5946 | MapLocationPicker.tsx:572 | already applied (shared key) |
| `map.apply_pin` | Apply pin | MapLocationPicker.tsx:587 | already applied (shared key) |
| `map.spots_aria` | Saved informal spot nicknames | MapLocationPicker.tsx:593 | already applied (shared key) |
| `map.save_spot_aria` | Save current pin as nickname | MapLocationPicker.tsx:597 | already applied (shared key) |
| `map.spot_placeholder` | Nickname current pin (e.g. College Gate, Hostel) | MapLocationPicker.tsx:598 | already applied (shared key) |
| `map.save_spot` | Save spot | MapLocationPicker.tsx:614 | already applied (shared key) |
| `map.delete_spot_aria` | Delete spot {name} | MapLocationPicker.tsx:638 | already applied (shared key) |

## OrderTrackMap.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `track.status.placed` | Order placed | OrderTrackMap.tsx:27 | already applied in the component |
| `track.status.accepted` | Restaurant accepted | OrderTrackMap.tsx:28 | already applied in the component |
| `track.status.preparing` | Being prepared | OrderTrackMap.tsx:29 | already applied in the component |
| `track.status.out_for_delivery` | On the way | OrderTrackMap.tsx:30 | already applied in the component |
| `track.status.delivered` | Delivered | OrderTrackMap.tsx:31 | already applied in the component |
| `track.status.cancelled` | Cancelled | OrderTrackMap.tsx:32 | already applied in the component |
| `track.waiting` | Scooter waiting at the restaurant | OrderTrackMap.tsx:173 | already applied in the component |
| `track.moving` | Scooter on the way to your pin | OrderTrackMap.tsx:174 | already applied in the component |
| `track.arrived` | Arrived at your pin | OrderTrackMap.tsx:175 | already applied in the component |
| `track.no_courier` | No courier was sent | OrderTrackMap.tsx:176 | already applied in the component |
| `track.title` | Delivery map | OrderTrackMap.tsx:179 | already applied in the component |
| `track.map_label` | Simulated delivery map from {restaurant} to your delivery pin | OrderTrackMap.tsx:183 | already applied in the component |
| `track.pin` | Your delivery pin | OrderTrackMap.tsx:186 | already applied in the component |
| `track.simulated` | Simulated delivery | OrderTrackMap.tsx:200 | already applied in the component |
| `track.distance` | {km} km straight line | OrderTrackMap.tsx:204 | already applied in the component |
| `track.from_to` | {restaurant} → your pin | OrderTrackMap.tsx:205 | already applied in the component |
| `track.simulated_route` | Simulated route: a straight line from the restaurant to your pin, not road directions. No real courier is tracked. | OrderTrackMap.tsx:208 | already applied in the component |
| `track.view_route` | View route | OrderTrackMap.tsx:223 | already applied in the component |

## Shop.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `error.session_expired` | Session expired. Sign in again. | Shop.tsx:19 | already applied (shared key) |
| `error.check_connection` | Check your connection and refresh. | Shop.tsx:166 | already applied (shared key) |
| `error.profile_unavailable` | Profile unavailable. Reload to retry. | Shop.tsx:206 | already applied (shared key) |
| `recip.ordering_for` | Ordering for: | Shop.tsx:376 | already applied (shared key) |
| `recip.clear_to_return` | Clear {city} basket to return to {home}? | Shop.tsx:379 | already applied (shared key) |
| `recip.clear_return` | Clear & return | Shop.tsx:380 | already applied (shared key) |
| `recip.stay` | Stay | Shop.tsx:381 | already applied (shared key) |
| `recip.back_to_self` | Back to Self | Shop.tsx:382 | already applied (shared key) |
| `cart.add_qty_aria` | Add quantity | Shop.tsx:391 | already applied (shared key) |
| `cart.add` | Add to cart | Shop.tsx:394 | already applied (shared key) |
| `cart.button` | Cart · ₹{total} | Shop.tsx:395, Shop.tsx:841 | already applied (shared key) |
| `auth.account_access` | Account access | Shop.tsx:486 | already applied (shared key) |
| `auth.email` | Email | Shop.tsx:487 | already applied (shared key) |
| `auth.password` | Password · 10 or more characters | Shop.tsx:488 | already applied (shared key) |
| `profile.delivery_location` | Delivery location | Shop.tsx:493 | already applied (shared key) |
| `profile.delivery_address` | Delivery address | Shop.tsx:521, Shop.tsx:700 | already applied (shared key) |
| `profile.delivery_city` | Delivery city | Shop.tsx:522, Shop.tsx:523 | already applied (shared key) |
| `profile.delivery_city` | Delivery city | Shop.tsx:522, Shop.tsx:523 | already applied (shared key) |
| `profile.latitude` | Latitude | Shop.tsx:527 | already applied (shared key) |
| `profile.longitude` | Longitude | Shop.tsx:528 | already applied (shared key) |
| `profile.use_demo_pin` | Use {city} demo pin | Shop.tsx:531 | already applied (shared key) |
| `profile.eta_pin_note` | ETA uses your map pin coordinates cleanly. | Shop.tsx:532 | already applied (shared key) |
| `profile.diet_limit` | Dietary preference & limit | Shop.tsx:537 | already applied (shared key) |
| `profile.saved_diet_aria` | Saved diet | Shop.tsx:538 | already applied (shared key) |
| `dietcard.fallback_desc` | Dietary preference | Shop.tsx:544 | already applied (shared key) |
| `profile.basket_limit` | Basket limit ₹ | Shop.tsx:548 | already applied (shared key) |
| `profile.allergies_title` | Permanent allergies & exclusions | Shop.tsx:553 | already applied (shared key) |
| `profile.ml_guard` | ML + Semantic Guard | Shop.tsx:554 | already applied (shared key) |
| `profile.verified_allergens` | Verified catalogue allergens | Shop.tsx:556 | already applied (shared key) |
| `profile.add_custom_allergy` | Add custom permanent allergy | Shop.tsx:558 | already applied (shared key) |
| `profile.add_custom_aria` | Add custom allergen | Shop.tsx:560 | already applied (shared key) |
| `profile.custom_placeholder` | e.g. sesame, mustard, mushroom, tamarind | Shop.tsx:561 | already applied (shared key) |
| `profile.add_exclusion` | Add exclusion | Shop.tsx:563 | already applied (shared key) |
| `profile.custom_list_aria` | Active custom exclusions | Shop.tsx:566 | already applied (shared key) |
| `profile.remove_custom_aria` | Remove custom exclusion {term} | Shop.tsx:569 | already applied (shared key) |
| `profile.allergy_note` | Permanent allergies always block verified labels + 3-layer ML/vector/LLM culinary derivatives. Unlisted terms also check dish & kitchen names (cross-contact unverified). | Shop.tsx:573 | already applied (shared key) |
| `auth.prompt_pending` | Sign in or create an account to send your prompt to Genie. | Shop.tsx:576 | already applied (shared key) |
| `profile.save` | Save profile | Shop.tsx:577 | already applied (shared key) |
| `auth.sign_out` | Sign out | Shop.tsx:578 | already applied (shared key) |
| `panel.create_account` | Create account | Shop.tsx:580 | already applied (shared key) |
| `panel.sign_in` | Sign in | Shop.tsx:580, Shop.tsx:839 | already applied (shared key) |
| `profile.dislikes_aria` | Dietary dislikes | Shop.tsx:632 | already applied (shared key) |
| `profile.dislikes_title` | Toggleable dietary dislikes | Shop.tsx:634 | already applied (shared key) |
| `profile.dislikes_hint` | Flip ON/OFF anytime | Shop.tsx:635 | already applied (shared key) |
| `profile.add_dislike_aria` | Add dietary dislike | Shop.tsx:638 | already applied (shared key) |
| `profile.dislike_placeholder` | e.g. cilantro, olives, bitter gourd | Shop.tsx:639 | already applied (shared key) |
| `profile.add_dislike` | Add dislike | Shop.tsx:640 | already applied (shared key) |
| `profile.no_dislikes` | No saved dislikes yet. Exclude an ingredient 4 times in chat or add one above. | Shop.tsx:643 | already applied (shared key) |
| `profile.delete_dislike_aria` | Delete dislike {term} | Shop.tsx:650 | already applied (shared key) |
| `recip.saved_aria` | Saved recipients | Shop.tsx:656 | already applied (shared key) |
| `recip.saved_title` | Saved Recipients (Friends & Family) | Shop.tsx:658 | already applied (shared key) |
| `common.cancel` | Cancel | Shop.tsx:659 | already applied (shared key) |
| `recip.add` | Add recipient | Shop.tsx:659 | already applied (shared key) |
| `recip.name` | Recipient name | Shop.tsx:664 | already applied (shared key) |
| `recip.name_placeholder` | e.g. Priya | Shop.tsx:664 | already applied (shared key) |
| `recip.nickname` | Nickname | Shop.tsx:665 | already applied (shared key) |
| `recip.landmark` | Nearby landmark | Shop.tsx:666 | already applied (shared key) |
| `recip.relationship` | Relationship | Shop.tsx:667, Shop.tsx:668 | already applied (shared key) |
| `recip.relationship` | Relationship | Shop.tsx:667, Shop.tsx:668 | already applied (shared key) |
| `recip.city` | Recipient city | Shop.tsx:673, Shop.tsx:674 | already applied (shared key) |
| `recip.city` | Recipient city | Shop.tsx:673, Shop.tsx:674 | already applied (shared key) |
| `recip.optional_diet` | Optional diet | Shop.tsx:680 | already applied (shared key) |
| `recip.optional_diet_aria` | Optional recipient diet | Shop.tsx:681 | already applied (shared key) |
| `recip.use_my_diet` | Use my diet | Shop.tsx:682 | already applied (shared key) |
| `profile.delivery_address` | Delivery address | Shop.tsx:521, Shop.tsx:700 | already applied (shared key) |
| `recip.address_placeholder` | Street / landmark | Shop.tsx:700 | already applied (shared key) |
| `common.lat` | Lat | Shop.tsx:702 | already applied (shared key) |
| `common.lng` | Lng | Shop.tsx:703 | already applied (shared key) |
| `recip.allergens` | Recipient allergens | Shop.tsx:705 | already applied (shared key) |
| `recip.save` | Save recipient | Shop.tsx:708 | already applied (shared key) |
| `recip.empty_note` | Save addresses in other cities to switch delivery without overwriting your Home profile. | Shop.tsx:711 | already applied (shared key) |
| `recip.inherited_diet` | Inherited diet | Shop.tsx:717 | already applied (shared key) |
| `recip.no_allergens` | No {list} | Shop.tsx:717 | already applied (shared key) |
| `recip.active` | Active | Shop.tsx:722 | already applied (shared key) |
| `recip.order_for` | Order for {name} | Shop.tsx:722 | already applied (shared key) |
| `recip.delete_aria` | Delete recipient {name} | Shop.tsx:723 | already applied (shared key) |
| `cart.refresh` | Refresh basket | Shop.tsx:740 | already applied (shared key) |
| `cart.empty` | Your basket is empty. Open a kitchen to add a dish. | Shop.tsx:743 | already applied (shared key) |
| `cart.explore_kitchens` | Explore kitchens | Shop.tsx:745 | already applied (shared key) |
| `cart.ask_genie_ideas` | Ask Genie for ideas | Shop.tsx:746 | already applied (shared key) |
| `cart.budget_usage` | Budget usage · {pct}% | Shop.tsx:757 | already applied (shared key) |
| `cart.over_limit` | Over basket limit by ₹{amount}. Adjust items or cap. | Shop.tsx:763 | already applied (shared key) |
| `cart.unlisted_note` | Unlisted custom exclusions ({list}): checked against dish & kitchen names only; kitchen cross-contact is unverified. | Shop.tsx:767 | already applied (shared key) |
| `cart.line_price` | ₹{price} each · {n} min prep | Shop.tsx:780 | already applied (shared key) |
| `cart.decrease_aria` | Decrease quantity | Shop.tsx:785 | already applied (shared key) |
| `cart.increase_aria` | Increase quantity | Shop.tsx:787 | already applied (shared key) |
| `cart.unlock` | Unlock | Shop.tsx:788 | already applied (shared key) |
| `cart.lock` | Lock | Shop.tsx:788 | already applied (shared key) |
| `common.remove` | Remove | Shop.tsx:790 | already applied (shared key) |
| `cart.replace_aria` | Replace {name} | Shop.tsx:792 | already applied (shared key) |
| `cart.swap_placeholder` | Swap with… | Shop.tsx:793 | already applied (shared key) |
| `cart.total_eta` | ₹{total} · {n} min estimated | Shop.tsx:796 | already applied (shared key) |
| `cart.includes_travel` | Includes {n} min travel to {city} · ₹{budget} limit | Shop.tsx:798 | already applied (shared key) |
| `cart.clear` | Clear cart | Shop.tsx:801 | already applied (shared key) |
| `shop.for_recipient` | For {name} · {city} | Shop.tsx:838 | already applied (shared key) |
| `shop.saved_prefs` | Saved preferences · {diet} | Shop.tsx:838 | already applied (shared key) |
| `shop.guest` | Guest browsing · Sign in to order | Shop.tsx:838 | already applied (shared key) |
| `panel.profile` | Profile | Shop.tsx:839 | already applied (shared key) |
| `panel.sign_in` | Sign in | Shop.tsx:580, Shop.tsx:839 | already applied (shared key) |
| `panel.genie` | Genie | Shop.tsx:840 | already applied (shared key) |
| `panel.orders` | Orders | Shop.tsx:840 | already applied (shared key) |
| `cart.button` | Cart · ₹{total} | Shop.tsx:395, Shop.tsx:841 | already applied (shared key) |
| `ops.inspect` | Inspect Genie | Shop.tsx:843 | already applied (shared key) |
| `shop.panel_restore_aria` | Restore panel size | Shop.tsx:856 | already applied (shared key) |
| `shop.panel_maximize_aria` | Maximise panel | Shop.tsx:856 | already applied (shared key) |
| `shop.panel_restore` | Restore size | Shop.tsx:856 | already applied (shared key) |
| `shop.panel_maximize` | Maximise | Shop.tsx:856 | already applied (shared key) |
| `shop.panel_minimize_aria` | Minimise panel | Shop.tsx:858 | already applied (shared key) |
| `shop.panel_minimize` | Minimise | Shop.tsx:858 | already applied (shared key) |
| `common.updating` | Updating… | Shop.tsx:860 | already applied (shared key) |

## SplitBillCard.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `split.calc_failed` | Unable to calculate split bill. | SplitBillCard.tsx:108 | already applied (shared key) |
| `split.vpa_format` | Check UPI VPA format (e.g. handle@bank). | SplitBillCard.tsx:134 | already applied (shared key) |
| `split.calculating` | Calculating proportional split… | SplitBillCard.tsx:158 | already applied (shared key) |
| `split.aria` | Squad proportional split bill and UPI share | SplitBillCard.tsx:164 | already applied (shared key) |
| `split.title` | Proportional Split Bill | SplitBillCard.tsx:168 | already applied (shared key) |
| `split.sum_ok` | Sum matches ₹{total} | SplitBillCard.tsx:173 | already applied (shared key) |
| `split.check_totals` | Check totals | SplitBillCard.tsx:174 | already applied (shared key) |
| `split.base` | Base ₹{amount} | SplitBillCard.tsx:188 | already applied (shared key) |
| `split.del` | + ₹{amount} del | SplitBillCard.tsx:189 | already applied (shared key) |
| `split.gst` | + ₹{amount} GST | SplitBillCard.tsx:190 | already applied (shared key) |
| `split.disc` | - ₹{amount} disc | SplitBillCard.tsx:191 | already applied (shared key) |
| `split.mark_paid_aria` | Mark {name} paid | SplitBillCard.tsx:200 | already applied (shared key) |
| `split.paid` | Paid | SplitBillCard.tsx:203 | already applied (shared key) |
| `split.qr_label` | Local UPI QR for {name} paying ₹{amount} to {vpa} | SplitBillCard.tsx:213 | already applied (shared key) |
| `split.payee_vpa` | Payee VPA: | SplitBillCard.tsx:218 | already applied (shared key) |
| `split.amount` | Amount: ₹{amount} (INR) | SplitBillCard.tsx:220 | already applied (shared key) |
| `split.open_upi` | Open UPI App | SplitBillCard.tsx:226 | already applied (shared key) |
| `split.copied` | Copied WhatsApp Split | SplitBillCard.tsx:239 | already applied (shared key) |
| `split.copy` | Copy WhatsApp Split | SplitBillCard.tsx:239 | already applied (shared key) |
| `split.manual_status` | Manual status: {paid}/{total} paid | SplitBillCard.tsx:242 | already applied (shared key) |
| `split.delivery` | Delivery ₹ | SplitBillCard.tsx:249 | already applied (shared key) |
| `split.gst_label` | GST ₹ | SplitBillCard.tsx:259 | already applied (shared key) |
| `split.discount` | Discount ₹ | SplitBillCard.tsx:269 | already applied (shared key) |
| `split.host_upi` | Host UPI ID (optional, local QR only) | SplitBillCard.tsx:281 | already applied (shared key) |
| `split.upi_placeholder` | e.g. aarav@okicici | SplitBillCard.tsx:288 | already applied (shared key) |
| `split.payee_name` | Payee Name | SplitBillCard.tsx:293 | already applied (shared key) |
| `split.host` | Squad Host | SplitBillCard.tsx:298 | already applied (shared key) |
| `split.generating` | Generating… | SplitBillCard.tsx:309 | already applied (shared key) |
| `split.generate` | Generate UPI Links & Local QR | SplitBillCard.tsx:309 | already applied (shared key) |
| `split.recalculate` | Recalculate Split | SplitBillCard.tsx:309 | already applied (shared key) |

## StreetLayer.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `street.use_grid` | Use coordinate grid | StreetLayer.tsx:32 | already applied (shared key) |
| `street.load` | Load street map | StreetLayer.tsx:32 | already applied (shared key) |
| `street.unavailable` | Street map unavailable. Pins still work. | StreetLayer.tsx:34 | already applied (shared key) |
| `street.note` | Street maps share the visible area with OpenStreetMap. | StreetLayer.tsx:34 | already applied (shared key) |

## ThemedSelect.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `select.placeholder` | Choose… | ThemedSelect.tsx:169 | already applied (shared key) |

## VoiceOrb.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `voice.shield_status` | Privacy shield · mic paused | VoiceOrb.tsx:226 | already applied (shared key) |
| `voice.shield_caption` | Privacy Shield Active — Mic Paused. Type your password; nothing is being heard. | VoiceOrb.tsx:239 | already applied (shared key) |
| `genie.you` | You | VoiceOrb.tsx:240 | already applied (shared key) |
| `voice.unmute_aria` | Unmute assistant | VoiceOrb.tsx:247 | already applied (shared key) |
| `voice.mute_aria` | Mute assistant | VoiceOrb.tsx:247 | already applied (shared key) |
| `voice.unmute` | Unmute | VoiceOrb.tsx:249 | already applied (shared key) |
| `voice.mute` | Mute | VoiceOrb.tsx:249 | already applied (shared key) |
| `voice.lang_title` | App and listening language: {now}. Click for {next}. | VoiceOrb.tsx:254 | already applied (shared key) |
| `voice.lang_aria` | Assistant listens in {now}. Switch the app to {next} | VoiceOrb.tsx:255 | already applied (shared key) |
| `voice.open_stage_label` | Open full-screen voice mode | VoiceOrb.tsx:261 | already applied in the component |
| `voice.open_stage` | Voice mode | VoiceOrb.tsx:262 | already applied in the component |
| `voice.off_aria` | Turn assistant off | VoiceOrb.tsx:266 | already applied (shared key) |
| `voice.off` | Off | VoiceOrb.tsx:267 | already applied (shared key) |
| `voice.orb_aria` | Voice assistant: {status} | VoiceOrb.tsx:271 | already applied (shared key) |

## main.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `explore.eta_title` | Estimated delivery · preparation plus travel | main.tsx:132 | already applied (shared key) |
| `unit.min` | {n} min | main.tsx:145, main.tsx:178 | already applied (shared key) |
| `common.eta` | ETA | main.tsx:146 | already applied (shared key) |
| `unit.min` | {n} min | main.tsx:145, main.tsx:178 | already applied (shared key) |
| `explore.unit.rating` | kitchen rating | main.tsx:187 | already applied (shared key) |
| `explore.unit.dishes` | matching dishes | main.tsx:188 | already applied (shared key) |
| `explore.unit.price` | lowest price in rupees | main.tsx:189 | already applied (shared key) |
| `explore.unit.eta` | quickest delivery in minutes | main.tsx:190 | already applied (shared key) |
| `explore.suggested` | Suggested now · {name} · {reason} | main.tsx:219 | already applied (shared key) |
| `explore.summary_aria` | Live search summary | main.tsx:220 | already applied (shared key) |
| `explore.sub.live` | in {city} · live | main.tsx:228 | already applied (shared key) |
| `explore.your_city` | your city | main.tsx:228 | already applied (shared key) |
| `explore.sub.rules` | filtered by your rules | main.tsx:229 | already applied (shared key) |
| `explore.sub.price` | lowest single-dish fit | main.tsx:230 | already applied (shared key) |
| `explore.sub.eta` | fastest to your pin | main.tsx:231 | already applied (shared key) |
| `explore.bars_title` | Per kitchen, in rating order · {unit} | main.tsx:269 | already applied (shared key) |
| `explore.hint.kitchen` | Select a kitchen to see its full menu | main.tsx:297 | already applied (shared key) |
| `explore.hint.eta` | Delivery time includes preparation and travel | main.tsx:298 | already applied (shared key) |
| `explore.empty.title` | No dishes match these filters | main.tsx:305 | already applied (shared key) |
| `explore.empty.body` | Try another price, delivery time or search. Your diet and allergen choices will stay in place. | main.tsx:307 | already applied (shared key) |
| `explore.empty.reset` | Clear search, spice & time | main.tsx:311 | already applied (shared key) |
| `explore.empty.edit_price` | Edit price limit | main.tsx:323 | already applied (shared key) |
| `unit.km` | {n} km | main.tsx:347, main.tsx:377, main.tsx:652, main.tsx:663 | already applied (shared key) |
| `explore.matching_one` | {n} matching dish | main.tsx:366 | already applied (shared key) |
| `explore.matching_other` | {n} matching dishes | main.tsx:367 | already applied (shared key) |
| `unit.km` | {n} km | main.tsx:347, main.tsx:377, main.tsx:652, main.tsx:663 | already applied (shared key) |
| `explore.prep` | Prep {n}m | main.tsx:384 | already applied (shared key) |
| `explore.travel` | Travel {n}m | main.tsx:387 | already applied (shared key) |
| `explore.from_price` | From ₹{price} | main.tsx:394 | already applied (shared key) |
| `kitchen.full_menu` | Full menu | main.tsx:396 | already applied (shared key) |
| `explore.view_on_map` | View on Map | main.tsx:402 | already applied (shared key) |
| `explore.show_more_dishes` | Show more dishes | main.tsx:409 | already applied (shared key) |
| `explore.show_more_kitchens` | Show more kitchens | main.tsx:409 | already applied (shared key) |
| `error.menu_unavailable` | The menu is unavailable. | main.tsx:484 | already applied (shared key) |
| `error.preview_start` | Could not start a fresh preview. | main.tsx:502 | already applied (shared key) |
| `error.menu_read` | Could not read the latest menu. Your session may have expired. | main.tsx:528 | already applied (shared key) |
| `error.taste_feedback` | Could not save your taste feedback. | main.tsx:589 | already applied (shared key) |
| `kitchen.reading_menu` | Reading the full menu… | main.tsx:593 | already applied (shared key) |
| `error.menu_retry` | Menu unavailable. Close and retry, or refresh your session. | main.tsx:609 | already applied (shared key) |
| `explore.title_lead` | On the | main.tsx:639 | already applied (shared key) |
| `explore.title_em` | menu | main.tsx:639 | already applied (shared key) |
| `common.loading` | Loading | main.tsx:644 | already applied (shared key) |
| `explore.sample_catalogue` | Sample catalogue | main.tsx:644 | already applied (shared key) |
| `fence.aria_explore` | Active area filter in Explore | main.tsx:648 | already applied (shared key) |
| `fence.near` | Near | main.tsx:652 | already applied (shared key) |
| `fence.area` | Area | main.tsx:652 | already applied (shared key) |
| `unit.km` | {n} km | main.tsx:347, main.tsx:377, main.tsx:652, main.tsx:663 | already applied (shared key) |
| `fence.radius_aria_explore` | Explore radius options | main.tsx:654 | already applied (shared key) |
| `unit.km` | {n} km | main.tsx:347, main.tsx:377, main.tsx:652, main.tsx:663 | already applied (shared key) |
| `fence.clear_aria_explore` | Clear Explore area fence | main.tsx:670 | already applied (shared key) |
| `common.clear` | Clear | main.tsx:673 | already applied (shared key) |
| `filter.search_placeholder` | Dish, cuisine or kitchen | main.tsx:683 | already applied (shared key) |
| `filter.search_aria` | Search menus | main.tsx:685 | already applied (shared key) |
| `filter.diet` | Diet | main.tsx:692 | already applied (shared key) |
| `filter.exclude_allergen` | Exclude allergen | main.tsx:705 | already applied (shared key) |
| `filter.no_exclusions` | No exclusions | main.tsx:717 | already applied (shared key) |
| `filter.allergens` | Allergens | main.tsx:718 | already applied (shared key) |
| `filter.no_allergen` | No {allergen} | main.tsx:722 | already applied (shared key) |
| `filter.up_to` | Up to ₹ | main.tsx:729 | already applied (shared key) |
| `filter.max_price_aria` | Maximum price | main.tsx:732 | already applied (shared key) |
| `filter.max_eta` | Maximum ETA | main.tsx:746 | already applied (shared key) |
| `filter.any_eta` | Any ETA | main.tsx:750 | already applied (shared key) |
| `filter.eta_under` | ≤ {n} min | main.tsx:753 | already applied (shared key) |
| `filter.spicy` | Spicy {n}+ | main.tsx:766 | already applied (shared key) |
| `corridor.toggle` | On My Way | main.tsx:776 | already applied (shared key) |
| `explore.view_aria` | Kitchen view | main.tsx:781 | already applied (shared key) |
| `explore.view_list` | List | main.tsx:782 | already applied (shared key) |
| `explore.view_map` | City Map | main.tsx:783 | already applied (shared key) |
| `explore.distance_from` | Distance from | main.tsx:785, main.tsx:786 | already applied (shared key) |
| `explore.distance_from` | Distance from | main.tsx:785, main.tsx:786 | already applied (shared key) |
| `explore.my_location` | My Location / Home | main.tsx:787 | already applied (shared key) |
| `explore.comparison_only` | Comparison only. Checkout uses your delivery pin. | main.tsx:791 | already applied (shared key) |
| `common.kitchen` | Kitchen | main.tsx:800 | already applied (shared key) |
| `common.reload` | Reload | main.tsx:818 | already applied (shared key) |
| `explore.checking_menu` | Checking the current menu… | main.tsx:841 | already applied (shared key) |
| `footer.note` | Dish prices in rupees · ETA uses your saved pin or a guest demo pin · Illustrations represent dish types and may differ from actual portions. Allergen labels come from the sample data. Kitchen cross-contact is unknown. | main.tsx:848 | already applied (shared key) |
| `kitchen.details_aria` | Menu details | main.tsx:855 | already applied (shared key) |
| `kitchen.menu` | Menu | main.tsx:874 | already applied (shared key) |
| `about.title` | How it works | main.tsx:874 | already applied (shared key) |
| `common.close` | Close | main.tsx:877 | already applied (shared key) |

## themes.tsx

| Key | English | Where | Note |
|---|---|---|---|
| `theme.change_aria` | Change theme · {name} | themes.tsx:129 | already applied (shared key) |
| `theme.change` | Change theme | themes.tsx:130 | already applied (shared key) |
| `theme.label` | Theme | themes.tsx:133 | already applied (shared key) |
| `theme.choose_aria` | Choose a theme | themes.tsx:137 | already applied (shared key) |
| `theme.choose` | Choose your theme | themes.tsx:138 | already applied (shared key) |

## Not translated on purpose

| File | String | Why |
|---|---|---|
| Shop.tsx | shop.askGenie("Plan a quick demo order within my budget") | prompt SENT to the agent, never shown as a label |
| Shop.tsx | setPanel("Genie") / open("Cart") / panel==="Sign in" … | panel names are state ids; only the rendered title/label is translated (panel.*) |
| Shop.tsx | "Bengaluru" (default city) | catalogue data |
| Checkout.tsx | send("message","Show eligible menu for selected outlet")  /  `Order from ${name}`  /  `Show dishes from ${alt.name}` | prompts SENT to the agent |
| Checkout.tsx | send("message","Confirm Allergy Removal"\|"Save Nickname"\|"Confirm Auto-Fix"\|"Save recipients"\|"Add Remaining"\|"Undo"\|"Cancel Workflow", …) | workflow command text SENT to the server; only the button label is translated |
| Checkout.tsx | trace lines: event.name · event.code · N ms,  `Bhashini ${source_lang}→en` | technical tool trace |
| Checkout.tsx | {styles[theme].name} Genie  /  “Genie ·” speaker label | brand |
| Checkout.tsx | o.badges ("Deadline Pick"), m.content, workflow.repair_notes, memory.cart.message, data.reason | server text |
| Checkout.tsx | Error("Session expired") | matched by startsWith in Shop.tsx |
| CorridorPanel.tsx | shop.askGenie(`Show menu for ${stop.name}`) | prompt SENT to the agent |
| BeatLastCard.tsx | { query: "beat my last order" } | API payload |
| themes.tsx | theme names ("Midnight Masala", "Cherry Pop", "Jade Garden", "Wok Express", "Saffron Press") and flavours ("Paneer biryani", …) | public labels / dish names |
| Hero.tsx | Twiggy <i>Genie</i> | brand |
| VoiceOrb.tsx | "EN" / "हिं" language chip, "Genie" caption speaker | language codes / brand |
| (all) | dish, restaurant, locality and city names; ₹ amounts; IST clock strings | catalogue data; prices keep ₹ and Latin digits (formatINR) |
