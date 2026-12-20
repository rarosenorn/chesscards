alter table "user" alter column "pieceSet" set default 'merida-alt';
update "user" set "pieceSet" = 'merida-alt' where "pieceSet" = 'standard';
