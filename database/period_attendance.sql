BEGIN;
CREATE TABLE IF NOT EXISTS elms.period_attendance (
  LIKE elms.attendance INCLUDING DEFAULTS,
  assignment_id text NOT NULL REFERENCES elms.teaching_assignments(id),
  subject_id text NOT NULL REFERENCES elms.grade_subjects(id),
  teacher_id text NOT NULL REFERENCES elms.users(id),
  period_time text NOT NULL,
  PRIMARY KEY (id),
  UNIQUE (assignment_id, teacher_id, period_time, attendance_date, student_id),
  FOREIGN KEY (student_id) REFERENCES elms.users(id),
  FOREIGN KEY (section_id) REFERENCES elms.sections(id)
);
ALTER TABLE elms.period_attendance ENABLE ROW LEVEL SECURITY;
COMMIT;
