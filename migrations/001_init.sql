CREATE TABLE games (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  event_date   date,
  event_time   time,
  location     text NOT NULL DEFAULT '',
  budget       text NOT NULL DEFAULT '',
  message      text NOT NULL DEFAULT '',
  admin_token  text NOT NULL UNIQUE,
  drawn_at     timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE participants (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id        uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  name           text NOT NULL,
  token          text NOT NULL UNIQUE,
  is_admin       boolean NOT NULL DEFAULT false,
  notes          text NOT NULL DEFAULT '',
  receiver_id    uuid REFERENCES participants(id) ON DELETE SET NULL,
  first_seen_at  timestamptz,
  last_seen_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT participants_unique_receiver UNIQUE (game_id, receiver_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX participants_game_idx ON participants(game_id);

CREATE TABLE wish_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id  uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  text            text NOT NULL,
  url             text NOT NULL DEFAULT '',
  price           text NOT NULL DEFAULT '',
  position        integer NOT NULL DEFAULT 0
);
CREATE INDEX wish_items_participant_idx ON wish_items(participant_id);

CREATE TABLE restrictions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id      uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  giver_id     uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  receiver_id  uuid NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('must', 'forbid')),
  both_ways    boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (giver_id <> receiver_id)
);
CREATE INDEX restrictions_game_idx ON restrictions(game_id);
