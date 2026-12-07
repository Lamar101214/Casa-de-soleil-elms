import { migrate } from '../../dist/js/shared/school.js';

export const DEMO_PASSWORD = 'SoleilDemo!2026';

export function seed() {
  const users = [
    { id: 'a1', name: 'ADMIN 1', username: 'admin', role: 'admin', active: true },
    { id: 't1', name: 'Kim, Dahyun', username: 'teacher', role: 'teacher', subject: 'English', active: true },
    { id: 's1', name: 'Uchinaga, Aeri', username: 'student', role: 'student', classId: 'c2', active: true },
    { id: 'p1', name: 'Park, Jin-Young', username: 'parent', role: 'parent', children: ['s1'], active: true },
    ...['Minjeong, Kim', 'Myoui, Mina', 'Jang, Wonyoung', 'Park, Jihyo', 'Marsh, Danielle', 'Minatozaki, Sana'].map(
      (name, i) => ({
        id: `s${i + 2}`,
        name,
        username: `student${i + 2}`,
        role: 'student',
        classId: 'c2',
        active: true,
      })
    ),
    ...[
      'Park, Bo-Gum',
      'Naoi, Rei',
      'Chou, Tzuyu',
      'Jeon, Jungkook',
      'Kwon, Ji-Young',
      'Kim, Tae-yeon',
      'Lee, Hyuk-Jae',
      'Hwang, Hyun-jin',
    ].map((name, i) => ({
      id: `t${i + 2}`,
      name,
      username: `teacher${i + 2}`,
      role: 'teacher',
      subject: [
        'Mother Tongue',
        'Mathematics',
        'Science',
        'Filipino',
        'TLE',
        'Araling Panlipunan',
        'MAPEH',
        'Edukasyon sa Pagpapakatao',
      ][i],
      active: true,
    })),
    { id: 'p2', name: 'Kim’s Parent', username: 'parent2', role: 'parent', children: ['s2'], active: true },
  ];

  const classes = ['4 - A', '4 - B', '4 - C', '5 - B', '5 - C'].map((name, i) => ({
    id: `c${i + 1}`,
    name,
    teacherId: 't1',
    time: ['07:00 - 08:00', '08:30 - 09:30', '11:30 - 12:30', '13:00 - 14:00', '14:00 - 15:00'][i],
    room: String(101 + i),
    days: [1, 2, 3, 4, 5],
  }));

  const subjects = ['MAPEH', 'English', 'Mathematics', 'Science', 'Araling Panlipunan', 'Filipino'];

  const modules = subjects.map((subject, i) => ({
    id: `m${i + 1}`,
    subject,
    classId: 'c2',
    teacherId: 't1',
    title: [
      'Music and art',
      'Reading together',
      'Numbers and patterns',
      'Living things',
      'Our community',
      'Pagbasa at pag-unawa',
    ][i],
    body: [
      'Listen to a favorite song with an adult. Clap the beat, then draw how the music makes you feel. Describe the colors you chose.',
      'Read a short story with an adult. Identify the characters, setting, and three events. Tell the story again in your own words.',
      'Count objects around your home. Make groups of two, five and ten. Write three addition sentences and explain your answers.',
      'Find three living things with an adult. Draw each one and describe what it needs to grow.',
      'Draw a map of your neighborhood. Mark your home, school, and places where people help the community.',
      'Bumasa ng isang maikling kuwento. Isulat ang mga tauhan at ang aral na iyong natutuhan.',
    ][i],
    url: '',
    published: true,
    createdAt: '2026-11-10T08:00:00Z',
  }));

  const assignments = subjects.map((subject, i) => ({
    id: `w${i + 1}`,
    subject,
    classId: 'c2',
    teacherId: 't1',
    title: [
      'My music drawing',
      'Story retelling',
      'Number patterns',
      'Living things poster',
      'Community map',
      'Maikling kuwento',
    ][i],
    instructions:
      'Complete the activity in your learning module. Submit your work here. Ask your teacher if you need help.',
    category: ['performance', 'written', 'exam', 'performance', 'written', 'written'][i],
    maxScore: 100,
    due: `2026-11-${16 + i}T17:00`,
    createdAt: '2026-11-10T08:00:00Z',
  }));

  const db = {
    version: 1,
    users,
    classes,
    modules,
    assignments,
    submissions: [
      {
        id: 'sub1',
        assignmentId: 'w1',
        studentId: 's1',
        text: 'I drew a bright sun while listening to music.',
        submittedAt: '2026-11-12T08:00:00Z',
        score: 90,
        feedback: 'Wonderful use of warm colors!',
      },
      {
        id: 'sub2',
        assignmentId: 'w2',
        studentId: 's2',
        text: 'My story has three friends who learn to share.',
        submittedAt: '2026-11-12T09:00:00Z',
        score: null,
        feedback: '',
      },
    ],
    progress: [
      { studentId: 's1', moduleId: 'm1' },
      { studentId: 's1', moduleId: 'm2' },
    ],
    attendance: users
      .filter((u) => u.role === 'student')
      .map((u) => ({ studentId: u.id, classId: 'c2', date: '2026-11-13', status: 'present' })),
    events: [
      {
        id: 'e1',
        title: 'Family learning day',
        date: '2026-11-20',
        time: '09:00',
        description: 'Families are invited to celebrate learning together.',
        classId: '',
        creatorId: 'a1',
      },
    ],
    announcements: [
      {
        id: 'an1',
        title: 'Welcome, Soleilians!',
        body: 'Explore your modules and assignment deadlines. This preview contains sample school records.',
        classId: '',
        authorId: 'a1',
        createdAt: '2026-11-13T08:00:00Z',
      },
    ],
    messages: [
      {
        id: 'msg1',
        from: 'p1',
        to: 't1',
        body: 'Good morning Ms. Kim! How is Aeri doing in class?',
        createdAt: '2026-11-13T08:00:00Z',
        status: 'visible',
      },
      {
        id: 'msg2',
        from: 't1',
        to: 'p1',
        body: 'Aeri is doing well. You can view her latest feedback in Grades.',
        createdAt: '2026-11-13T08:05:00Z',
        status: 'visible',
      },
    ],
    tasks: [{ id: 'task1', userId: 't1', title: 'Prepare a quiz for 4 - B', done: false }],
    audit: [],
  };

  migrate(db);
  return addDemoAcademics(db);
}

export function addDemoAcademics(db) {
  if (db.academicDemoSeeded) return db;

  // Add illustrative records once without replacing existing browser work
  const learner = {
    id: 's-grade5',
    name: 'Santos, Marco',
    username: 'student5demo',
    role: 'student',
    classId: 'c4',
    active: true,
  };
  if (!db.users.some((u) => u.id === learner.id)) db.users.push(learner);

  const en = { id: 'en-grade5', studentId: learner.id, sectionId: 'c4', yearId: 'sy-2026', status: 'confirmed' };
  db.enrollments.push(en);

  for (const gs of db.gradeSubjects.filter((s) => s.gradeId === 'g5')) {
    db.subjectEnrollments.push({ id: 'se5-' + gs.id, enrollmentId: en.id, subjectId: gs.id });
  }

  const sampleLessons = {
    g4: ['Reading together', 'Finding the main idea', 'Making inferences', 'Sharing a short report'],
    g5: ['Reading with purpose', 'Comparing perspectives', 'Researching a topic', 'Presenting an argument'],
  };

  for (const gradeId of ['g4', 'g5']) {
    const gs = db.gradeSubjects.find((s) => s.gradeId === gradeId && s.name === 'English');

    for (let q = 1; q <= 4; q++) {
      if (gradeId === 'g4' && q === 1) continue;
      db.curriculum.push({
        id: `sample-${gradeId}-q${q}`,
        subjectId: gs.id,
        subject: gs.name,
        yearId: gs.yearId,
        gradeId,
        quarter: q,
        kind: 'lesson',
        title: sampleLessons[gradeId][q - 1],
        body: `Sample ${
          gradeId === 'g4' ? 'Grade 4' : 'Grade 5'
        } English lesson for Quarter ${q}. Read a short passage with an adult, discuss its main idea, and explain your reasoning. Replace this sample with the school's approved lesson or PDF.`,
        status: 'published',
        version: 1,
        createdAt: '2026-11-10T08:00:00Z',
        url: '',
      });
    }

    db.curriculum.push({
      id: 'sample-activity-' + gradeId,
      subjectId: gs.id,
      subject: gs.name,
      yearId: gs.yearId,
      gradeId,
      quarter: 2,
      kind: 'activity',
      title: gradeId === 'g4' ? 'My story organizer' : 'Compare two characters',
      instructions:
        'Read the assigned passage and organize your ideas. Submit a written response or a photo of your worksheet.',
      rubric: 'Ideas: 10 points. Supporting details: 10 points.',
      category: 'written',
      maxScore: 20,
      status: 'published',
      version: 1,
      createdAt: '2026-11-10T08:00:00Z',
    });

    db.curriculum.push({
      id: 'sample-quiz-' + gradeId,
      subjectId: gs.id,
      subject: gs.name,
      yearId: gs.yearId,
      gradeId,
      quarter: 1,
      kind: 'quiz',
      title: 'Reading check · ' + (gradeId === 'g4' ? 'Grade 4' : 'Grade 5'),
      instructions: 'Choose one answer for each question.',
      category: 'exam',
      maxScore: 10,
      status: 'published',
      version: 1,
      createdAt: '2026-11-10T08:00:00Z',
      questions: [
        {
          id: 'q1',
          type: 'mcq',
          prompt: 'Which part of a story tells where and when it happens?',
          options: ['Setting', 'Title', 'Author'],
          answer: 0,
        },
        {
          id: 'q2',
          type: 'boolean',
          prompt: 'A character is a person or being in a story.',
          options: ['True', 'False'],
          answer: 0,
        },
      ],
    });
  }

  db.academicDemoSeeded = true;
  return db;
}