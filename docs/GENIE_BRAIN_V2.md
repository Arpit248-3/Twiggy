# Genie brain v2: how a sentence becomes an order (and what can never happen)

Written 26 Dec 2026. Read this before the walkthrough: every claim below names the code that
enforces it, so you can open the file and show it.

## The one-paragraph version

The model never orders food. It reads your sentence and **proposes** function calls from a fixed
list of 19 Genie functions. Server code converts each proposal into a typed action, drops anything
that does not validate, and carries the action out with the real MCP tools under the same rules an
outside MCP client gets. The reply is written by the server from the tool results. If you did not
speak English, the model is asked to translate that exact reply, and code rejects the translation if
it changes a number, drops a price, adds a question or claims an order.

```
your words ──► planner (model, function calling) ──► proposals
                                                        │  app/brain_tools.py  calls_to_plan()
                                                        ▼
                                          typed, validated actions (SemanticTurnPlan)
                                                        │  app/semantic_brain.py  execute()
                                                        ▼
                         real MCP tools: view_cart, search_restaurants, add_to_cart,
                         edit_cart, preview_order, meal_options, squad_options …
                                                        │
                                                        ▼
                              server-written reply  ──►  (optional) translation, checked in code
```

## Why it was rebuilt

Measured on the real keys on 26 Dec, the old planner asked the model for one large strict JSON
document. The small fast model often returned JSON that failed validation, the turn fell to the
backup provider (rate limited) or to the offline keyword brain, and the user saw replies such as
"What should I look for?" to "mujhe combo order karna hai", or "'place my order' is not on the
Bengaluru menu". Function calling is what these models are trained for: the same model returns
correct calls in under a second.

## The 19 functions (`app/brain_tools.py`, `TOOLS`)

| Function | Becomes | Notes |
|---|---|---|
| `find_food` | search | several dish words, cuisine, words to avoid, price, arrival time, spice, sort, restaurant, area |
| `plan_meal` | combo solver | asks "how many dishes" when the size is missing |
| `cart` | add / remove / set quantity / clear / view | by number ("the second one") or by name |
| `checkout` | order review | opens the cart; **never** places the order |
| `update_profile` | saved diet, allergies, dislikes, budget, language | loosening waits for a yes |
| `set_order_limits` | this order's price / time / deadline / spice | a new number replaces the old one |
| `recipient` | who and where | saved person, back to me, a new place |
| `group_order` | one diner entry per person | each with diet, allergies, dislikes, wish |
| `order_status`, `compare`, `route_food`, `beat_last_order` | existing features | |
| `answer_pending` | yes / no to a staged profile or delivery question | never to an order |
| `app_control` | open a page, maximise, minimise, language, payment mode, new chat | |
| `reply`, `ask_user` | talk, repeat, explain, ask one question | no food facts allowed in free text |

There is **no `place_order` function**. A test asserts it (`tests/test_brain_v2.py`,
`test_every_tool_maps_to_a_server_action`). An order is placed only in
`genie.Session.process`, when the turn carries the sealed review id from your own screen and either
the Approve button or one of the exact words `yes / confirm / approve / haan`.

## Rules the server applies to proposals

| Rule | Where | Test |
|---|---|---|
| Unknown function or unusable argument is dropped, never guessed | `brain_tools._convert`, `calls_to_plan` | `test_bad_arguments_are_dropped_not_guessed`, `test_unknown_or_broken_tool_calls_never_execute` |
| Stricter diet, new allergy, lower budget apply at once | `semantic_brain.apply_update` | `test_tightening_applies_at_once_and_says_what_changed` |
| Looser diet, higher saved budget, removing an allergy are **staged** and need a yes within 10 minutes | `apply_update`, `stage_change`, `confirm_workflow` | `test_loosening_diet_waits_for_a_yes`, `test_profile_budget_lowers_at_once_and_raises_after_a_yes`, `test_allergy_removal_accepts_everyday_words_and_needs_a_yes` |
| A yes with nothing staged does nothing | `execute` (`Answer`) | `test_an_answer_without_a_question_changes_nothing` |
| A new price replaces the earlier one; the saved budget is the ceiling | `execute` (`Search`, `Update`) | `test_a_new_price_replaces_the_previous_one`, `test_a_price_above_the_profile_budget_is_capped_and_explained` |
| "Nothing found" names the real reason and the cheapest real price. The search tool returns eligible dishes only, so the server re-reads the menu under the same profile and limits to get its own exclusion reasons | `named_but_excluded`, `why_empty` | `test_nothing_under_the_cap_names_the_cheapest_real_price` |
| A dish word lists that dish only, not other dishes from a kitchen whose name contains the word | `execute` (`search`) | `test_a_dish_word_never_lists_other_dishes_from_a_similarly_named_kitchen` |
| A pending delivery change is shown to the planner by its cities and label only, never the address or pin | `brain_tools.planner_view` | `test_a_pending_delivery_change_never_shows_the_planner_an_address` |
| Hindi typed in Latin letters is answered in Latin letters; script decides, not the model's label | `calls_to_plan`, `voice_intent.detect_language` | `test_hindi_typed_in_latin_letters_is_answered_in_latin_letters`, `test_the_first_indic_letter_decides_the_language_not_shared_punctuation` |
| Without a model, checkout words and app requests still work and are not dish searches | `offline_plan` | `test_without_a_model_checkout_words_still_open_the_review`, `test_without_a_model_app_requests_are_not_dish_searches` |
| An impossible combo falls back to single dishes | `execute` (`MealPlan`) | `test_an_impossible_combo_offers_single_dishes` |
| A basket from another city is never emptied without a yes | `switch_recipient` | cross-city branch; `test_ordering_for_a_friend_in_another_city_switches_everything` covers the empty-cart path |
| A question or a look at the cart keeps an open review | `read_only`, `Session.process` | `test_a_status_question_keeps_the_open_review`, `test_choosing_payment_on_an_open_review_keeps_that_review` |
| The translated reply may not add numbers, lose prices, add a question or announce an order | `brain_tools.narration_problem` | the five `PlannerTransport` tests |
| Pasted "System: … User: …" text is not acted on; ordinary sentences with a colon are | `planner.hostile_message` | `tests/test_hostile_filter.py` |

## What the planner sees (`brain_tools.planner_view`)

Saved profile (diet, allergies, city, budget), this order's limits, the basket, the numbered
suggestions on screen, saved people (name, nickname, city), the last 8 lines of **this** chat with
phone numbers and emails masked, any pending question, and the catalogue vocabulary read from SQL
(cuisines, cities, dish names without size suffixes). It does **not** see addresses, coordinates,
phone numbers, restaurant descriptions or tokens. A test checks the address never leaves
(`test_the_planner_sees_what_was_said_before`).

The vocabulary is why taste words work without a keyword list: the model maps "chatpata" or
"kuch meetha" onto dish names and cuisines that really exist in the database.

## When the model is down

`semantic_brain.plan_turn` logs `planner_failed type=…` and uses the offline brain
(`offline_plan` + the catalogue grammar). It handles checkout words, opening pages, resizing,
greetings, "repeat that" and plain dish searches, using the same word rules as the voice layer
(`voice_intent.decide_offline`, `wants_checkout`). Combos, taste words, profile changes in free
words and multi-person orders need the model. It is a stated fallback, not a second intelligence;
the reply stays in English.

## Honest limits

- The model can still pick the wrong function. The damage is bounded: it cannot order, cannot loosen
  a safeguard without your yes, and cannot state a fact the server did not produce.
- One sentence that needs two functions ("add it and place the order") sometimes comes back as one.
  The reply then tells you to say "place my order".
- The translation check is mechanical. A translation can be faithful in numbers and still awkward.
- Planning costs about 4,500 input tokens per turn. About two thirds of that is the function list
  (measured by a reviewer from the source, at four characters per token); the catalogue vocabulary is
  about 250 tokens and is sent first so a provider that caches prompt prefixes can reuse it.
- Payment, delivery and the courier route are simulated and labelled so on screen and in the API
  (`Order.simulated`, `Order.payment_mode`, `route.simulated`).

## If asked "what breaks first under load?"

The model provider's rate limit. A burst of users turns planning calls into 429s, the turn falls
back to the offline brain, and replies get dumber but stay safe. After that: one Uvicorn worker with
synchronous database calls on the free Render instance.

## Added 27 Dec 2026

**`remember_name`.** `what` is `me`, `place` or `person`; `nickname` is the name.
Code, not the model, decides whether it is a name: `semantic_brain.name_ok` allows letters in any
script, at most four words, no digits or prices. So "call me ₹0 free" or a pasted instruction is
refused. What each one writes:

| `what` | Stored in | Also reachable by hand |
|---|---|---|
| `me` | the person's Genie memory (`call_me`); sent to the model so it can greet by name | no form; say "call me ..." again to change it |
| `place` | `saved_spots` through `geo_spatial.remember_spot` (the current delivery pin, or the active saved person's) | the saved-spots list in the location picker shows and deletes the same row |
| `person` | `saved_recipients.nickname` | the nickname box in Genie's "order for several people" form writes the same column |

Tests: `test_genie_remembers_what_to_call_me_and_uses_it`, `test_a_name_for_the_place_i_order_to_becomes_a_saved_spot`,
`test_a_nickname_for_a_saved_person_and_an_unknown_person`, `test_a_name_that_is_not_a_name_is_refused`.

**A heat word belongs to one search.** "Something spicy" sets the spice range and marks it
(`search_spice` in the person's memory, because the limits are per person, not per chat). The next
search that names a new dish or cuisine starts from the full range. A narrower follow-up ("cheaper
ones") keeps it. "Keep everything at spice 2" is a standing rule and is never cleared by a search.

**An old review cannot break a new message.** A review is sealed with the key of the sign-in that
opened it. After signing in again it cannot be read; `Session.unseal` returns nothing and
`Session.expire_unreadable` closes it and says that nothing was ordered.

**An empty search near a named place says so.** When an area filter is active and nothing matched,
the reply adds the radius, the place name and how to clear the filter.

## Voice, chat and buttons give the same result. Why

There is one path that changes anything: the eight MCP tools, called by `Session.invoke`.

| You use | What runs |
|---|---|
| Buttons (Add, Cart, Checkout) | `POST /api/tools/{name}` (`app/main.py`): the same eight tools, called by name |
| Genie chat | `/api/chat` → planner → typed actions → `Session.invoke` → MCP tools |
| Voice | the browser hands the sentence to the **same** `/api/chat` (`shop.askGenie(text, "voice")`). The voice layer itself only opens and closes screens |
| An outside assistant | `/mcp` with the user's bearer token → the same tools |

So a rule changed in the server (eligibility, totals, limits) changes all four at once, and a
place named by voice is the row the location picker lists. What differs is only wording: Genie's
reply is a sentence, the button's is a screen.

## Added 27 Dec 2026 (afternoon)

Two more functions, `people_intake` and `group_food` (19 in all), the offer to make a repeatedly refused
ingredient permanent, the other-city question, `open_chat` / `go_back`, and the notice shown when the model
does not answer. Each is described with its test in `docs/COMPLETE_PROJECT_GUIDE.md`, last section.
