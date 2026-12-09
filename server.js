const express = require('express');
const path = require('path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const session = require('express-session');
const crypto = require('node:crypto');

const app = express();
const db = new DatabaseSync(path.join(__dirname, 'mentor-launchpad.db'));

app.use(express.json());

app.use(session({
  secret: 'mentor-launchpad-local-demo-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax'
  }
}));

db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS demo_mentors (
    mentor_id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lessons (
    module_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    learning_outcomes_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lesson_sections (
    section_id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL,
    section_order INTEGER NOT NULL,
    heading TEXT NOT NULL,
    body TEXT NOT NULL,
    FOREIGN KEY (module_id) REFERENCES lessons(module_id),
    UNIQUE (module_id, section_order)
  );

  CREATE TABLE IF NOT EXISTS lesson_assignments (
    assignment_id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL,
    title TEXT NOT NULL,
    instructions TEXT NOT NULL,
    FOREIGN KEY (module_id) REFERENCES lessons(module_id)
  );

  CREATE TABLE IF NOT EXISTS quiz_questions (
    question_id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL,
    question_order INTEGER NOT NULL,
    prompt TEXT NOT NULL,
    options_json TEXT NOT NULL,
    correct_answer TEXT NOT NULL,
    correct_feedback TEXT NOT NULL,
    incorrect_feedback TEXT NOT NULL,
    FOREIGN KEY (module_id) REFERENCES lessons(module_id),
    UNIQUE (module_id, question_order)
  );

  CREATE TABLE IF NOT EXISTS mentor_lesson_progress (
    mentor_id INTEGER NOT NULL,
    module_id TEXT NOT NULL,
    viewed_sections_json TEXT NOT NULL DEFAULT '[]',
    completed_assignments_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (mentor_id, module_id),
    FOREIGN KEY (mentor_id) REFERENCES demo_mentors(mentor_id),
    FOREIGN KEY (module_id) REFERENCES lessons(module_id)
  );

  CREATE TABLE IF NOT EXISTS quiz_attempts (
    attempt_id INTEGER PRIMARY KEY AUTOINCREMENT,
    mentor_id INTEGER NOT NULL,
    question_id TEXT NOT NULL,
    selected_answer TEXT NOT NULL,
    is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
    submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (mentor_id) REFERENCES demo_mentors(mentor_id),
    FOREIGN KEY (question_id) REFERENCES quiz_questions(question_id)
  );

  CREATE TABLE IF NOT EXISTS lesson_resources (
    resource_id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL,
    title TEXT NOT NULL,
    file_path TEXT NOT NULL,
    FOREIGN KEY (module_id) REFERENCES lessons(module_id)
  );
`);

const demoUsername = 'demo';
const demoPassword = 'demo123';
const demoSalt = crypto.randomBytes(16).toString('hex');
const demoPasswordHash = crypto
  .scryptSync(demoPassword, demoSalt, 64)
  .toString('hex');

db.prepare(`
  INSERT INTO demo_mentors
    (mentor_id, username, display_name, password_hash)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (username) DO UPDATE SET
    display_name = excluded.display_name,
    password_hash = excluded.password_hash
`).run(
  1,
  demoUsername,
  'Demo Mentor',
  `${demoSalt}:${demoPasswordHash}`
);

const lessons = [
  require('./content/mentor-expectations-module.json'),
  require('./content/google-voice-setup-module.json'),
  require('./content/email-signature-module.json')
];
const lessonOrder = new Map(
  lessons.map((lesson, index) => [lesson.moduleId, index])
);

const insertLesson = db.prepare(`
  INSERT OR IGNORE INTO lessons
    (module_id, title, learning_outcomes_json)
  VALUES (?, ?, ?)
`);

const insertSection = db.prepare(`
  INSERT OR IGNORE INTO lesson_sections
    (section_id, module_id, section_order, heading, body)
  VALUES (?, ?, ?, ?, ?)
`);

const insertAssignment = db.prepare(`
  INSERT OR IGNORE INTO lesson_assignments
    (assignment_id, module_id, title, instructions)
  VALUES (?, ?, ?, ?)
`);

const insertQuestion = db.prepare(`
  INSERT OR IGNORE INTO quiz_questions
    (question_id, module_id, question_order, prompt, options_json,
     correct_answer, correct_feedback, incorrect_feedback)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

for (const lesson of lessons) {
  insertLesson.run(
    lesson.moduleId,
    lesson.title,
    JSON.stringify(lesson.learningOutcomes)
  );

  lesson.sections.forEach((section, index) => {
    insertSection.run(
      section.sectionId,
      lesson.moduleId,
      index + 1,
      section.heading,
      section.body
    );
  });

  lesson.assignments.forEach((assignment) => {
    insertAssignment.run(
      assignment.assignmentId,
      lesson.moduleId,
      assignment.title,
      assignment.instructions
    );
  });

  lesson.quizBank.forEach((question, index) => {
    insertQuestion.run(
      question.questionId,
      lesson.moduleId,
      index + 1,
      question.prompt,
      JSON.stringify(question.options),
      question.correctAnswer,
      question.feedback.correct,
      question.feedback.incorrect
    );
  });
}

const renamedImagePath = path.join(
  __dirname,
  'storage',
  'gmail-signature-settings.webp'
);
const originalImagePath = path.join(
  __dirname,
  'storage',
  'Gmail signature settings guide.webp'
);
const imageFilePath = fs.existsSync(renamedImagePath)
  ? 'storage/gmail-signature-settings.webp'
  : 'storage/Gmail signature settings guide.webp';

if (!fs.existsSync(renamedImagePath) && !fs.existsSync(originalImagePath)) {
  console.warn('Gmail signature instructional image was not found in storage.');
}

db.prepare(`
  INSERT OR IGNORE INTO lesson_resources
    (resource_id, module_id, title, file_path)
  VALUES (?, ?, ?, ?)
`).run(
  'gmail-signature-settings',
  'm01-email-signature',
  'Gmail Signature settings guide',
  imageFilePath
);

function requireMentor(req, res, next) {
  if (!req.session.mentorId) {
    return res.status(401).json({ error: 'Please sign in first.' });
  }

  next();
}

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Enter a username and password.' });
  }

  const mentor = db.prepare(`
    SELECT mentor_id, display_name, password_hash
    FROM demo_mentors
    WHERE username = ?
  `).get(username);

  if (!mentor) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  const [salt, savedHashHex] = mentor.password_hash.split(':');
  const savedHash = Buffer.from(savedHashHex, 'hex');
  const submittedHash = crypto.scryptSync(password, salt, 64);

  const passwordMatches =
    savedHash.length === submittedHash.length &&
    crypto.timingSafeEqual(savedHash, submittedHash);

  if (!passwordMatches) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  req.session.mentorId = mentor.mentor_id;
  req.session.displayName = mentor.display_name;

  res.json({ displayName: mentor.display_name });
});

app.post('/api/logout', requireMentor, (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({ error: 'Could not sign out.' });
    }

    res.clearCookie('connect.sid', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/'
    });
    res.json({ success: true });
  });
});

app.get('/api/lessons', requireMentor, (req, res) => {
  const lessonList = db.prepare(`
    SELECT module_id AS moduleId, title
    FROM lessons
    ORDER BY rowid
  `).all();

  lessonList.sort(
    (left, right) => lessonOrder.get(left.moduleId) - lessonOrder.get(right.moduleId)
  );

  res.json(lessonList);
});

app.get('/api/lessons/:moduleId', requireMentor, (req, res) => {
  const { moduleId } = req.params;

  const lesson = db.prepare(`
    SELECT module_id, title, learning_outcomes_json
    FROM lessons
    WHERE module_id = ?
  `).get(moduleId);

  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found.' });
  }

  const sections = db.prepare(`
    SELECT section_id AS sectionId, heading, body
    FROM lesson_sections
    WHERE module_id = ?
    ORDER BY section_order
  `).all(moduleId);

  const assignments = db.prepare(`
    SELECT assignment_id AS assignmentId, title, instructions
    FROM lesson_assignments
    WHERE module_id = ?
    ORDER BY rowid
  `).all(moduleId);

  const resources = db.prepare(`
    SELECT resource_id AS resourceId, title
    FROM lesson_resources
    WHERE module_id = ?
    ORDER BY rowid
  `).all(moduleId).map(resource => ({
    ...resource,
    url: `/api/resources/${encodeURIComponent(resource.resourceId)}`
  }));

  const quizBank = db.prepare(`
    SELECT question_id AS questionId, prompt, options_json
    FROM quiz_questions
    WHERE module_id = ?
    ORDER BY question_order
  `).all(moduleId).map((question) => ({
    questionId: question.questionId,
    prompt: question.prompt,
    options: JSON.parse(question.options_json)
  }));

  res.json({
    moduleId: lesson.module_id,
    title: lesson.title,
    learningOutcomes: JSON.parse(lesson.learning_outcomes_json),
    sections,
    assignments,
    resources,
    quizBank
  });
});

app.get('/api/resources/:resourceId', requireMentor, (req, res) => {
  const resource = db.prepare(`
    SELECT file_path
    FROM lesson_resources
    WHERE resource_id = ?
  `).get(req.params.resourceId);

  if (!resource || !resource.file_path.startsWith('storage/')) {
    return res.status(404).json({ error: 'Resource not found.' });
  }

  const absolutePath = path.resolve(__dirname, resource.file_path);
  res.sendFile(absolutePath, error => {
    if (error && !res.headersSent) {
      res.status(404).json({ error: 'Resource file not found.' });
    }
  });
});

app.post('/api/quiz-attempts', requireMentor, (req, res) => {
  const { questionId, selectedAnswer } = req.body || {};

  if (typeof questionId !== 'string' || typeof selectedAnswer !== 'string') {
    return res.status(400).json({
      error: 'A question and selected answer are required.'
    });
  }

  const question = db.prepare(`
    SELECT correct_answer, options_json,
           correct_feedback, incorrect_feedback
    FROM quiz_questions
    WHERE question_id = ?
  `).get(questionId);

  if (!question) {
    return res.status(404).json({ error: 'Question not found.' });
  }

  const options = JSON.parse(question.options_json);

  if (!options.includes(selectedAnswer)) {
    return res.status(400).json({
      error: 'That answer is not one of the choices.'
    });
  }

  const isCorrect = selectedAnswer === question.correct_answer;

  db.prepare(`
    INSERT INTO quiz_attempts
      (mentor_id, question_id, selected_answer, is_correct)
    VALUES (?, ?, ?, ?)
  `).run(
    req.session.mentorId,
    questionId,
    selectedAnswer,
    isCorrect ? 1 : 0
  );

  res.json({
    isCorrect,
    feedback: isCorrect
      ? question.correct_feedback
      : question.incorrect_feedback
  });
});

app.get('/api/quiz-attempts/:moduleId', requireMentor, (req, res) => {
  const { moduleId } = req.params;

  const lesson = db.prepare(
    'SELECT module_id FROM lessons WHERE module_id = ?'
  ).get(moduleId);

  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found.' });
  }

  const attempts = db.prepare(`
    SELECT
      q.question_id AS questionId,
      a.selected_answer AS selectedAnswer,
      a.is_correct AS isCorrect,
      CASE
        WHEN a.is_correct = 1 THEN q.correct_feedback
        ELSE q.incorrect_feedback
      END AS feedback
    FROM quiz_questions q
    JOIN quiz_attempts a ON a.question_id = q.question_id
    WHERE q.module_id = ?
      AND a.mentor_id = ?
      AND a.attempt_id = (
        SELECT MAX(latest.attempt_id)
        FROM quiz_attempts latest
        WHERE latest.mentor_id = a.mentor_id
          AND latest.question_id = a.question_id
      )
    ORDER BY q.question_order
  `).all(moduleId, req.session.mentorId).map(attempt => ({
    ...attempt,
    isCorrect: attempt.isCorrect === 1
  }));

  res.json(attempts);
});

app.get('/api/progress/:moduleId', requireMentor, (req, res) => {
  const { moduleId } = req.params;

  const lesson = db.prepare(
    'SELECT module_id FROM lessons WHERE module_id = ?'
  ).get(moduleId);

  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found.' });
  }

  const progress = db.prepare(`
    SELECT viewed_sections_json, completed_assignments_json
    FROM mentor_lesson_progress
    WHERE mentor_id = ? AND module_id = ?
  `).get(req.session.mentorId, moduleId);

  res.json({
    viewedSections: progress
      ? JSON.parse(progress.viewed_sections_json)
      : [],
    completedAssignments: progress
      ? JSON.parse(progress.completed_assignments_json)
      : []
  });
});

app.post('/api/progress/:moduleId', requireMentor, (req, res) => {
  const { moduleId } = req.params;
  const { viewedSections, completedAssignments } = req.body || {};

  if (!Array.isArray(viewedSections) || !Array.isArray(completedAssignments)) {
    return res.status(400).json({
      error: 'Progress must contain two lists.'
    });
  }

  const lesson = db.prepare(
    'SELECT module_id FROM lessons WHERE module_id = ?'
  ).get(moduleId);

  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found.' });
  }

  const validSections = new Set(
    db.prepare(`
      SELECT section_id FROM lesson_sections WHERE module_id = ?
    `).all(moduleId).map(row => row.section_id)
  );

  const savedSections = [...new Set(viewedSections)]
    .filter(id => validSections.has(id));

  // In this interface, practice checklist steps are stored as zero-based numbers.
  const savedAssignments = [...new Set(completedAssignments)]
    .filter(index => Number.isInteger(index) && index >= 0 && index < 20);

  db.prepare(`
    INSERT INTO mentor_lesson_progress
      (mentor_id, module_id, viewed_sections_json, completed_assignments_json)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (mentor_id, module_id) DO UPDATE SET
      viewed_sections_json = excluded.viewed_sections_json,
      completed_assignments_json = excluded.completed_assignments_json,
      updated_at = CURRENT_TIMESTAMP
  `).run(
    req.session.mentorId,
    moduleId,
    JSON.stringify(savedSections),
    JSON.stringify(savedAssignments)
  );

  res.json({
    viewedSections: savedSections,
    completedAssignments: savedAssignments
  });
});

// Serve only the front-end folder. The JSON lesson files stay off the public URL.
app.use(express.static(path.join(__dirname, 'mentor-launchpad')));

app.listen(3000, () => {
  console.log('Mentor Launchpad is running at http://localhost:3000');
});