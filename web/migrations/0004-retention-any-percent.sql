alter table "user" drop constraint if exists "user_desiredRetention_check";
alter table "user" add constraint "user_desiredRetention_check" check ("desiredRetention" > 0 and "desiredRetention" < 1);
alter table decks drop constraint if exists decks_desired_retention_check;
alter table decks add constraint decks_desired_retention_check check (desired_retention > 0 and desired_retention < 1);
