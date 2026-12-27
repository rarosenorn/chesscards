alter table decks add column unlocked boolean not null default false;
alter table marketplace_deck_instances add column unlocked_decks uuid[] not null default '{}';
