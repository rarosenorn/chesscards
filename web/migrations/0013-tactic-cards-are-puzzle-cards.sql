-- The card type "tactic" is now "puzzle". A board to be played, whose mark
-- was "puzzle", is "interactive", as the app calls it.
update cards set front = replace(front::text, '"puzzle": true', '"interactive": true')::jsonb where front::text like '%"puzzle": true%';
update cards set back = replace(back::text, '"puzzle": true', '"interactive": true')::jsonb where back::text like '%"puzzle": true%';
update marketplace_cards set front = replace(front::text, '"puzzle": true', '"interactive": true')::jsonb where front::text like '%"puzzle": true%';
update marketplace_cards set back = replace(back::text, '"puzzle": true', '"interactive": true')::jsonb where back::text like '%"puzzle": true%';
update decks set description = replace(description::text, '"puzzle": true', '"interactive": true')::jsonb where description::text like '%"puzzle": true%';
update marketplace_decks set description = replace(description::text, '"puzzle": true', '"interactive": true')::jsonb where description::text like '%"puzzle": true%';
update marketplace_change_requests set description = replace(description::text, '"puzzle": true', '"interactive": true')::jsonb where description::text like '%"puzzle": true%';
update marketplace_upload_requests set description = replace(description::text, '"puzzle": true', '"interactive": true')::jsonb where description::text like '%"puzzle": true%';

alter table cards drop constraint cards_card_type_check;
update cards set card_type = 'puzzle' where card_type = 'tactic';
alter table cards add constraint cards_card_type_check check (card_type in ('basic', 'puzzle', 'article'));
alter table marketplace_cards drop constraint marketplace_cards_card_type_check;
update marketplace_cards set card_type = 'puzzle' where card_type = 'tactic';
alter table marketplace_cards add constraint marketplace_cards_card_type_check check (card_type in ('basic', 'puzzle', 'article'));
alter table marketplace_card_instances drop constraint marketplace_card_instances_card_type_check;
update marketplace_card_instances set card_type = 'puzzle' where card_type = 'tactic';
alter table marketplace_card_instances add constraint marketplace_card_instances_card_type_check check (card_type in ('basic', 'puzzle', 'article'));

alter table "user" rename column "tacticLadder" to "puzzleLadder";
alter table "user" rename constraint "user_tacticLadder_not_null" to "user_puzzleLadder_not_null";
alter table decks rename column tactic_ladder to puzzle_ladder;
alter table marketplace_decks rename column tactic_ladder to puzzle_ladder;
alter table marketplace_subdecks rename column tactic_ladder to puzzle_ladder;
alter table marketplace_deck_instances rename column tactic_ladder_overrides to puzzle_ladder_overrides;
alter table marketplace_deck_instances rename constraint marketplace_deck_instances_tactic_ladder_overrides_not_null to marketplace_deck_instances_puzzle_ladder_overrides_not_null;
