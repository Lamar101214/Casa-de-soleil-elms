<div align="center">
  <h1>Casa De Soleil eLMS</h1>
  <p><strong>A Web-Based Electronic Learning Management System with Role-Based Access Control</strong></p>
  <p>
    <a href="https://github.com/Lamar101214/Casa-de-soleil-elms">Repository</a> ·
    <a href="#-run-on-your-computer">Setup</a> ·
    <a href="https://casa-de-soleil-elms.onrender.com/">Deployment</a>
  </p>
</div>

## Overview

**A unified school and family web portal for Casa De Soleil Child Development Center.** Responsive HTML5, compiled Tailwind CSS, and modular Vanilla JavaScript backed by a Node API and PostgreSQL. It replaces disconnected paper logs, standalone spreadsheets, and group chats with a single role-based platform for Administrators, Teachers, Students, and Parents.

*Original Figma reference: [CasaDeSoleil](https://www.figma.com/design/raDAFj9pTXlm9QQnaQmsVh/CasaDeSoleil)*

##  Collaborators

<div align="center">
  <table>
    <tr>
      <td align="center">
        <a href="https://github.com/Lamar101214">
          <img src="https://github.com/Lamar101214.png" width="100px;" alt="Laurenz Marion S. Talabucon"/><br />
          <sub><b>@Lamar101214</b></sub>
        </a>
      </td>
      <td align="center">
        <a href="https://github.com/Huyoa123">
          <img src="https://github.com/Huyoa123.png" width="100px;" alt="Aeirouz Q. Huyoa"/><br />
          <sub><b>@Huyoa123</b></sub>
        </a>
      </td>
      <td align="center">
        <a href="https://github.com/Uncletylr">
          <img src="https://github.com/Uncletylr.png" width="100px;" alt="Jofred Miguel B. Lacanilao"/><br />
          <sub><b>@Uncletylr</b></sub>
        </a>
      </td>
      <td align="center">
        <a href="https://github.com/chyloumerced662-a11y">
          <img src="https://github.com/chyloumerced662-a11y.png" width="100px;" alt="Chylou E. Merced"/><br />
          <sub><b>@chyloumerced662-a11y</b></sub>
        </a>
      </td>
    </tr>
  </table>
  <p>Developed by a four-member BSIT development team at STI College Balagtas.</p>
</div>

## Project Context

**Application Development and Emerging Technologies (1st Semester, SY 2026–2027)** — Developed for Casa De Soleil Child Development Center under the guidance of **Professor Alejandro Jr. Burgos**.

### Project Adviser

<div align="center">
  <table>
    <tr>
      <td align="center">
        <a href="https://github.com/abbrgsjr">
          <img src="https://github.com/abbrgsjr.png" width="100px;" alt="Professor Alejandro Jr. Burgos"/><br />
          <sub><b>Prof. Alejandro Jr. Burgos</b></sub><br />
          <sub>Project Adviser</sub>
        </a>
      </td>
    </tr>
  </table>
</div>

The main project uses an original burgundy, muted gold, and cream interface, authorized as a redesign of the original Figma implementation. The original school crest and assets remain, while navigation, typography, spacing, cards, and dashboards have been rebuilt.

All four roles open on a tailored dashboard:
- **Admins** get the school overview, searchable account directory with side-panel editing, teacher cards, moderation, CSV reports, print summary, and a JSON backup export.
- **Teachers** get a review queue and side-by-side grading.
- **Students** get next activities and unfinished lessons.
- **Parents** get linked-child progress and feedback.

Existing server RBAC and academic rules are preserved. The browser uses the Node API for all four roles, and school records are stored in PostgreSQL.

## 📚 Academic Revision – December 2, 2026

Start with [ACADEMIC_SETUP.md](ACADEMIC_SETUP.md) for the full setup order and migration notes. Admins now own the curriculum by school year, grade, subject, and quarter; teachers release versioned activities to their own sections. Confirmed enrollment drives student content. Includes four-quarter lessons, PDF uploads, timed MCQ/True-False quizzes, quarterly grade views, configurable category weights, and preserved enrollment history. Existing older records migrate automatically.


