alter table cards add column solved boolean not null default false;
alter table marketplace_card_instances add column solved boolean not null default false;

-- a tactic answer's log has no FSRS state; rating 3 is Correct. One never
-- answered since its deck was reset has no last_review.
update cards c set solved = true
where c.card_type = 'tactic' and c.last_review is not null and (c.reps > 0 or c.finished_at is not null
	or exists (select 1 from review_logs l where l.card_id = c.id and l.rating = 3 and l.state is null));
update marketplace_card_instances c set solved = true
where c.card_type = 'tactic' and c.last_review is not null and (c.reps > 0 or c.finished_at is not null
	or exists (select 1 from review_logs l where l.marketplace_card_instance_id = c.id and l.rating = 3 and l.state is null));
