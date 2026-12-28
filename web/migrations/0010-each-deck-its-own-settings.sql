alter table "user"
	add column "reviewsInOrder" boolean not null default false,
	add column "subdeckProgression" boolean not null default true,
	add column "tacticLadder" int[] not null default '{14,60,180}';
alter table marketplace_subdecks add column reviews_in_order boolean;
alter table marketplace_deck_instances add column review_order_overrides jsonb not null default '{}';

update marketplace_subdecks ms set reviews_in_order = md.reviews_in_order
from marketplace_decks md where md.id = ms.marketplace_deck_id;
update marketplace_decks set tactic_ladder = '{14,60,180}' where tactic_ladder is null;
with recursive down(id, ladder) as (
	select ms.id, coalesce(ms.tactic_ladder, md.tactic_ladder)
	from marketplace_subdecks ms join marketplace_decks md on md.id = ms.marketplace_deck_id
	where ms.parent_id is null
	union all
	select ms.id, coalesce(ms.tactic_ladder, down.ladder)
	from marketplace_subdecks ms join down on ms.parent_id = down.id
)
update marketplace_subdecks ms set tactic_ladder = down.ladder from down where down.id = ms.id;

-- every deck of every library, and the settings it followed until now: the
-- review order of the deck at the top, and the nearest retention and tactic
-- ladder at it or above it
create temp table library on commit drop as
	select d.user_id, d.id, d.parent_id, null::uuid instance_id, d.reviews_in_order reviews, d.desired_retention retention, d.tactic_ladder ladder
	from decks d
	union all
	select i.user_id, i.id, i.parent_id, i.id, coalesce(i.reviews_in_order, md.reviews_in_order),
		(i.retention_overrides ->> i.id::text)::double precision, md.tactic_ladder
	from marketplace_deck_instances i join marketplace_decks md on md.id = i.marketplace_deck_id
	union all
	select i.user_id, ms.id, coalesce(ms.parent_id, i.id), i.id, false,
		(i.retention_overrides ->> ms.id::text)::double precision, ms.tactic_ladder
	from marketplace_subdecks ms join marketplace_deck_instances i on i.marketplace_deck_id = ms.marketplace_deck_id;

create temp table followed on commit drop as
	with recursive up as (
		select * from library
		union all
		select up.user_id, up.id, above.parent_id, up.instance_id, above.reviews,
			coalesce(up.retention, above.retention), coalesce(up.ladder, above.ladder)
		from up join library above on above.user_id = up.user_id and above.id = up.parent_id
	)
	select up.user_id, up.id, up.instance_id, up.reviews,
		coalesce(up.retention, u."desiredRetention") retention, coalesce(up.ladder, '{14,60,180}') ladder
	from up join "user" u on u.id = up.user_id
	where up.parent_id is null;

update decks d set reviews_in_order = f.reviews, desired_retention = f.retention, tactic_ladder = f.ladder
from followed f where f.id = d.id and f.instance_id is null;
update marketplace_deck_instances i set review_order_overrides = f.reviews, retention_overrides = f.retention
from (
	select instance_id, jsonb_object_agg(id::text, reviews) reviews, jsonb_object_agg(id::text, retention) retention
	from followed where instance_id is not null group by instance_id
) f where f.instance_id = i.id;
