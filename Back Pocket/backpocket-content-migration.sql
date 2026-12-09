-- BackPocket: shared-content migration (run once in Supabase SQL Editor)
-- Source: bricecolby/IPT660, Sarah_working, Back Pocket/index.html
-- Source Git blob: 10ed45e5d900336caaac597d24864aa988fa6e07
-- This is an additive, transactional migration, not an app replacement.
-- It preserves all existing tip rows, including your edited classroom-reset tip.
-- It does not alter accounts, private_notes, learner_progress, or their policies.
-- Keep this file with your project after you have run it successfully.
-- If you see an error, stop and share the message; do not delete existing tables.

begin;

-- Prevent accidentally running against a project without the existing tips table.
do $check$
begin
  if to_regclass('public.tips') is null then
    raise exception 'Existing public.tips table not found. Check that you opened the BackPocket project.';
  end if;
end;
$check$;

-- Three new tables hold shared instructional content, never learner records.
-- Plain CREATE TABLE deliberately stops rather than reusing an unknown schema.
create table public.tip_topics (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,99}$'),
  title text not null check (char_length(btrim(title)) > 0),
  description text not null,
  tone text not null default 'blue' check (tone in ('blue', 'sage', 'sand')),
  sort_order integer not null unique
);

create table public.checkin_questions (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,99}$'),
  prompt text not null check (char_length(btrim(prompt)) > 0),
  options jsonb not null check (
    jsonb_typeof(options) = 'array' and jsonb_array_length(options) >= 2
  ),
  weight integer not null default 1 check (weight > 0),
  sort_order integer not null unique
);

create table public.content_settings (
  id text primary key check (id = 'backpocket'),
  learning_outcomes jsonb not null check (jsonb_typeof(learning_outcomes) = 'array'),
  reflection_title text not null,
  reflection_instructions text not null,
  quiz_title text not null,
  quiz_intro text not null
);

-- Guests and signed-in learners can READ shared content, not change it.
-- Only these three new tables get new grants and policies.
alter table public.tip_topics enable row level security;
alter table public.checkin_questions enable row level security;
alter table public.content_settings enable row level security;

revoke all on table public.tip_topics, public.checkin_questions,
  public.content_settings from public, anon, authenticated;

grant select on table public.tip_topics, public.checkin_questions,
  public.content_settings to anon, authenticated;

create policy "Read shared tip topics"
  on public.tip_topics for select to anon, authenticated using (true);
create policy "Read shared check-in questions"
  on public.checkin_questions for select to anon, authenticated using (true);
create policy "Read shared content settings"
  on public.content_settings for select to anon, authenticated using (true);

insert into public.tip_topics (id, title, description, tone, sort_order)
values
  ('classroom', 'Classroom management', 'Attention, transitions, and everyday routines.', 'blue', 10),
  ('planning', 'Planning and workload', 'A smaller next step when everything feels urgent.', 'sage', 20),
  ('communication', 'Communication', 'Clear conversations with the people around you.', 'blue', 30),
  ('support', 'Well-being and support', 'Boundaries, breathing room, and asking for help.', 'sand', 40);

-- IDs q1 through q6 and the order of each option are kept exactly as before.
-- Existing saved answers therefore keep the same meaning.
-- These are self-report questions, not graded or clinical diagnostic questions.
insert into public.checkin_questions (id, prompt, options, weight, sort_order)
values
  ('q1', 'What feels hardest right now?', '[["Getting students focused","classroom"],["Keeping up with preparation","planning"],["Knowing how to approach a conversation","communication"],["Having enough support for myself","support"]]'::jsonb, 1, 10),
  ('q2', 'Which moment would you most like help with?', '[["Moving the class between activities","classroom"],["Deciding what to prepare first","planning"],["Asking a mentor for useful feedback","communication"],["Switching off after the school day","support"]]'::jsonb, 1, 20),
  ('q3', 'Where does your available time disappear?', '[["Repeating classroom directions","classroom"],["Grading and making new materials","planning"],["Sorting out unclear expectations","communication"],["Trying to manage too much on my own","support"]]'::jsonb, 1, 30),
  ('q4', 'What would make tomorrow a little easier?', '[["A clearer classroom routine","classroom"],["A smaller and more realistic plan","planning"],["A way to start a difficult conversation","communication"],["An agreed boundary or someone to talk to","support"]]'::jsonb, 1, 40),
  ('q5', 'What would you like to try first?', '[["A short whole-class reset","classroom"],["Reusing an existing resource","planning"],["Preparing one specific question","communication"],["Taking a permitted pause or asking for help","support"]]'::jsonb, 1, 50),
  ('q6', 'Which area should your suggestions emphasize?', '[["Classroom attention and transitions","classroom"],["Planning and workload","planning"],["Communication and expectations","communication"],["Well-being and support","support"]]'::jsonb, 2, 60);

insert into public.content_settings
  (id, learning_outcomes, reflection_title, reflection_instructions, quiz_title, quiz_intro)
values (
  'backpocket',
  '["Find a tip relevant to an immediate teaching challenge.","Choose one practical next action that fits local expectations.","Reflect privately on what helped and identify when more support is needed."]'::jsonb,
  'Try it and reflect',
  'Choose one tip to try when appropriate. Optionally add a private note about what you tried and whether it helped. No submission or grading is required.',
  'Quick check-in',
  'Six short questions to suggest a starting point. There are no right or wrong answers. Skip anything you do not want to answer.'
);

-- Add missing sample tips. Never overwrite an existing tip or change its ID.
-- If your table still has just the initial tip, this adds the other eleven.
-- Resource links continue to open external websites, not embedded services.
insert into public.tips
  (id, topic, title, summary, steps, minutes, caution, resource_label, resource_url)
values
  ('classroom-reset', 'classroom', 'When students are off task', 'Reset with one clear action, not a longer explanation.',
   '[["Pause briefly","Move to a visible spot and use your established attention signal."],["Name one action","Give a specific direction, such as: Close your notebook and look at the example."],["Restart","Notice students following the direction, then return to the next task."]]'::jsonb, 1, 'Follow your mentor''s guidance, school procedures, and individual student support plans. A whole-class reset will not address every student''s needs.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('classroom-transition', 'classroom', 'Make the next transition clearer', 'Tell students what changes and what happens first.',
   '[["Name the destination","Say what students will work on next."],["Give the first move","State one observable action: Put away the materials and bring your notebook."],["Check before releasing","Ask a student to repeat the first step, then begin."]]'::jsonb, 1, 'Adapt directions to students'' communication and accessibility needs.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('classroom-directions', 'classroom', 'When you keep repeating directions', 'Make the next step visible and check understanding.',
   '[["Shorten the direction","Keep only what students need to do next."],["Make it visible","Write or display the step where students can refer to it."],["Check understanding","Ask: What will you do first? Reteach briefly if needed."]]'::jsonb, 1, 'If confusion continues, check task difficulty and individual learning needs with your mentor.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('planning-priority', 'planning', 'When planning feels impossible', 'Choose the one task that makes tomorrow easier.',
   '[["List tomorrow''s essentials","Write down what learners actually need for the next class."],["Pick one must-do","Choose the most important preparation task, not the most polished one."],["Make it smaller","Define a version you can finish in your available planning time."]]'::jsonb, 1, 'Keep required safety, accessibility, accommodations, and school expectations in place.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('planning-feedback', 'planning', 'When the grading pile keeps growing', 'Clarify what needs detailed feedback before doing it all.',
   '[["Identify the purpose","Decide what this work should tell you about student learning."],["Choose a focused response","Ask your mentor whether feedback can focus on one criterion."],["Use what you notice","Plan a short reteach for patterns rather than repeating the same comment."]]'::jsonb, 1, 'Use only approaches permitted by your mentor and school assessment policy.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('planning-reuse', 'planning', 'You do not have to start from scratch', 'Ask for an existing example before creating something new.',
   '[["Name the need","Identify the objective or routine you need to support."],["Ask your team","Request a school-approved example or resource from your mentor."],["Adapt one thing","Adjust it for your learners rather than rebuilding the entire resource."]]'::jsonb, 1, 'Respect licensing, privacy, accessibility, and school-approved material requirements.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('communication-mentor', 'communication', 'Ask your mentor for specific help', 'A focused question makes it easier to get useful support.',
   '[["Describe one moment","Share what happened without naming students in this app."],["Name the help you need","Try: Could you model how you would start that transition?"],["Agree on a next step","Choose one action and a time to check back."]]'::jsonb, 1, 'Use approved channels for student-specific or sensitive information.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('communication-family', 'communication', 'Before a difficult family conversation', 'Prepare observations and a question, not a judgment.',
   '[["Check the process","Ask your mentor which communication channel and approach to use."],["Separate observation from interpretation","Write what you observed and one concrete example."],["Invite their perspective","Prepare a respectful question about what may help the learner."]]'::jsonb, 1, 'Follow school policy. Discuss sensitive concerns with your mentor before contacting a family.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('communication-clarify', 'communication', 'When expectations are unclear', 'Ask what success looks like before doing extra work.',
   '[["Name the uncertainty","Identify the expectation you do not understand."],["Ask for an example","Try: Can you show me a completed version or the key criteria?"],["Confirm the priority","Restate the next action and deadline in the approved channel."]]'::jsonb, 1, 'Use school and university guidance when expectations conflict.',
   'BYU McKay School of Education', 'https://education.byu.edu/'),
  ('support-pause', 'support', 'Take a brief reset between tasks', 'Find a small pause without adding another task list.',
   '[["Check the moment","Make sure learners are safely supervised and you can pause."],["Take a short break","Drink water, stretch, or sit quietly for a moment if available."],["Choose one next action","Return to the nearest manageable task rather than the whole day."]]'::jsonb, 1, 'A brief pause cannot solve an unsustainable workload. Ask for support when demands exceed what you can manage.',
   'BYU Counseling and Psychological Services', 'https://caps.byu.edu/'),
  ('support-boundary', 'support', 'When work follows you home', 'Clarify one realistic boundary with your mentor.',
   '[["Identify one pressure","Notice which recurring task is expanding beyond available time."],["Discuss what can change","Ask your mentor what can be simplified, shared, or postponed."],["Agree on a stopping point","Choose an achievable end point while honoring required duties."]]'::jsonb, 1, 'Workload pressures are not a personal failure. A useful plan may require changes beyond your individual habits.',
   'BYU Counseling and Psychological Services', 'https://caps.byu.edu/'),
  ('support-ask', 'support', 'You can ask for more support', 'Choose a person or service rather than handling it alone.',
   '[["Name what you need","Decide whether you need help with teaching, workload, or personal support."],["Choose a starting point","Consider your mentor, university supervisor, or an appropriate BYU service."],["Make a simple request","Try: I am having difficulty managing this. Could we discuss the next step?"]]'::jsonb, 1, 'This prototype is not an emergency or clinical service and does not monitor requests for help. Review eligibility and options on the external provider''s website.',
   'BYU Counseling and Psychological Services', 'https://caps.byu.edu/')
on conflict (id) do nothing;

-- Sanity checks: an error here rolls back this whole migration.
do $check$
begin
  if (select count(*) from public.tip_topics) <> 4 then
    raise exception 'Expected four topics.';
  end if;
  if (select count(*) from public.checkin_questions) <> 6 then
    raise exception 'Expected six check-in questions.';
  end if;
  if (select count(*) from public.content_settings) <> 1 then
    raise exception 'Expected one content settings record.';
  end if;
  if (select count(*) from public.tips where id in ('classroom-reset', 'classroom-transition', 'classroom-directions', 'planning-priority', 'planning-feedback', 'planning-reuse', 'communication-mentor', 'communication-family', 'communication-clarify', 'support-pause', 'support-boundary', 'support-ask')) <> 12 then
    raise exception 'Some expected tip IDs are missing.';
  end if;
end;
$check$;

commit;

-- This returns four rows so you can verify that the migration finished.
-- Tips may be greater than twelve if you already added other content.
select 'tip_topics' as table_name, count(*) as total_rows from public.tip_topics
union all
select 'tips', count(*) from public.tips
union all
select 'checkin_questions', count(*) from public.checkin_questions
union all
select 'content_settings', count(*) from public.content_settings;
