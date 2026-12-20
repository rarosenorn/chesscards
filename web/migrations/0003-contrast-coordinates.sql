alter table "user" add column "contrastCoordinates" boolean not null default false;
update "user" set "boardTheme" = 'default', "contrastCoordinates" = true where "boardTheme" = 'default-contrast';
