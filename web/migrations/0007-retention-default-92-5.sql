alter table "user" alter column "desiredRetention" set default 0.925;
update "user" set "desiredRetention" = 0.925 where "desiredRetention" = 0.95;
