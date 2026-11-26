-- The four standard drills and the fixed list of coaching tags.

insert into drills (key, name, unit, lower_is_better, sort, instructions) values
  ('lap', 'Timed full lap', 's', true, 1,
   '["Start standing at the goal line", "Skate one full lap of the rink, outside the circles", "Film from the bench; time from first movement to crossing the goal line"]'),
  ('cross', 'Crossover circuit', 's', true, 2,
   '["Figure-eight around both end-zone circles", "Forward crossovers only", "Film from behind the net"]'),
  ('shot', 'Shot accuracy (10 shots)', '/10', false, 3,
   '["10 wrist shots from the top of the circle", "Four corner targets in the net", "Count clean target hits"]'),
  ('puck', 'Puck-handling slalom', 's', true, 4,
   '["Weave through 6 pylons and back", "Puck must stay under control", "A knocked pylon adds 1 second"]');

insert into label_tags (key, name, category) values
  ('stride_length', 'Stride length', 'Skating'),
  ('knee_bend', 'Knee bend / stays low', 'Skating'),
  ('edge_work', 'Edge work', 'Skating'),
  ('crossover_left', 'Crossovers to the left', 'Skating'),
  ('crossover_right', 'Crossovers to the right', 'Skating'),
  ('first_step', 'First-step quickness', 'Skating'),
  ('weight_transfer', 'Weight transfer', 'Shooting'),
  ('release', 'Release speed', 'Shooting'),
  ('follow_through', 'Follow-through', 'Shooting'),
  ('accuracy', 'Accuracy', 'Shooting'),
  ('head_up', 'Head up', 'Puck control'),
  ('puck_protection', 'Puck protection', 'Puck control'),
  ('hands', 'Soft hands', 'Puck control'),
  ('tight_turns', 'Control in tight turns', 'Puck control'),
  ('positioning', 'Positioning', 'Game sense'),
  ('decision', 'Decision-making', 'Game sense'),
  ('effort', 'Effort / compete', 'Game sense');
