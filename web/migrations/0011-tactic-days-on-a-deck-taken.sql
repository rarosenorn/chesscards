alter table marketplace_deck_instances add column tactic_ladder_overrides jsonb not null default '{}';
