// Generates deliberately messy "old resume" PDFs (fictional person) used by the test-suite.
import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));

function single() {
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  doc.pipe(fs.createWriteStream(path.join(dir, 'messy-single.pdf')));
  doc.font('Helvetica-Bold').fontSize(20).text('RIYA MEHTA', { align: 'center' });
  doc.font('Helvetica').fontSize(10).text('Mumbai, Maharashtra | +91 98765 43210 | riya.mehta@example.com', { align: 'center' });
  doc.fillColor('blue').text('LinkedIn', { align: 'center', link: 'https://www.linkedin.com/in/riyamehta-dev', continued: false }).fillColor('black');
  doc.text('github.com/riyamehta-dev', { align: 'center' });
  doc.moveDown(0.8);
  const H = (t) => { doc.moveDown(0.6); doc.font('Helvetica-Bold').fontSize(13).text(t); doc.font('Helvetica').fontSize(10.5); };
  H('CAREER OBJECTIVE');
  doc.text('Hard-working team player seeking a challenging position in a reputed organization where I can utilize my skills and grow along with the company.');
  H('WORK HISTORY');
  doc.font('Helvetica-Bold').text('Infosys Ltd  -  Systems Engineer', { continued: true }).font('Helvetica').text('    Jul 2023 - Present');
  doc.text('\u2022 Responsible for developing backend services in Java and Spring Boot');
  doc.text('\u2022 Worked on SQL query optimization for the billing module which reduced report time by 40%');
  doc.text('\u2022 Helped in migrating legacy modules to microservices and wrote unit tests using JUnit');
  doc.moveDown(0.4);
  doc.font('Helvetica-Bold').text('Zoho Corp, Chennai', { continued: true }).font('Helvetica').text('    06/2022 - 12/2022');
  doc.font('Helvetica-Oblique').text('Software Developer Intern');
  doc.font('Helvetica').text('* Developed REST APIs in Node.js and Express for an internal HR tool used by 200+ employees');
  doc.text('* Participated in code reviews and daily stand-ups');
  H('ACADEMIC PROJECTS');
  doc.font('Helvetica-Bold').text('Smart Parking System (Python, OpenCV, Flask)');
  doc.font('Helvetica').text('- Made a license plate recognition system that detects free parking slots from camera feed');
  doc.text('- Accuracy was 92% on test dataset of 500 images');
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').text('Student Portal | React, MongoDB');
  doc.font('Helvetica').text('- Built a portal for students to view results and attendance');
  H('EDUCATION');
  doc.font('Helvetica-Bold').text('B.E. Computer Engineering, University of Mumbai', { continued: true }).font('Helvetica').text('   2019 - 2023');
  doc.text('CGPA: 8.7/10');
  doc.text('HSC - 88% (2019), SSC - 94% (2017)');
  H('TECHNICAL SKILLS');
  doc.text('Languages: Java, Python, JavaScript, SQL, C++');
  doc.text('Frameworks: Spring Boot, React, Node.js, Express, Flask');
  doc.text('Tools: Git, Docker, JUnit, Postman, MySQL, MongoDB');
  H('ACHIEVEMENTS');
  doc.text('\u2022 Winner, Smart India Hackathon 2022 (Software Edition)');
  doc.text('\u2022 Google Cloud Certified - Associate Cloud Engineer');
  doc.text('\u2022 Hobbies: reading, cricket, travelling');
  doc.end();
}

function twoCol() {
  const doc = new PDFDocument({ size: 'A4', margin: 0 });
  doc.pipe(fs.createWriteStream(path.join(dir, 'two-column.pdf')));
  doc.rect(0, 0, 190, 842).fill('#2b3a55');
  doc.fillColor('white').font('Helvetica-Bold').fontSize(18).text('ARJUN NAIR', 20, 40, { width: 160 });
  doc.font('Helvetica').fontSize(9).text('Full Stack Developer', 20, 85, { width: 160 });
  doc.font('Helvetica-Bold').fontSize(11).text('CONTACT', 20, 130);
  doc.font('Helvetica').fontSize(9).text('arjun.nair@example.com', 20, 148).text('+91 91234 56780', 20, 162).text('Pune, India', 20, 176);
  doc.font('Helvetica-Bold').fontSize(11).text('SKILLS', 20, 215);
  doc.font('Helvetica').fontSize(9).text('JavaScript, TypeScript, React, Node.js, MongoDB, PostgreSQL, Docker, AWS', 20, 233, { width: 150 });
  doc.font('Helvetica-Bold').fontSize(11).text('EDUCATION', 20, 320);
  doc.font('Helvetica').fontSize(9).text('B.Tech Information Technology', 20, 338, { width: 150 }).text('VIT Pune, 2020 - 2024', 20, 366, { width: 150 }).text('CGPA 8.9', 20, 380);
  doc.fillColor('black');
  const x = 215, w = 360;
  doc.font('Helvetica-Bold').fontSize(13).text('EXPERIENCE', x, 40);
  doc.font('Helvetica-Bold').fontSize(10.5).text('Full Stack Developer - Nimbus Labs', x, 62, { width: w });
  doc.font('Helvetica-Oblique').fontSize(9.5).text('Aug 2024 - Present', x, 77);
  doc.font('Helvetica').fontSize(10).text('\u2022 Built dashboards in React and TypeScript that cut support tickets by 25%', x, 94, { width: w });
  doc.text('\u2022 Wrote Node.js microservices handling 10k requests per day', x, 124, { width: w });
  doc.font('Helvetica-Bold').fontSize(10.5).text('Web Intern - PixelCraft', x, 160, { width: w });
  doc.font('Helvetica-Oblique').fontSize(9.5).text('Jan 2024 - Jun 2024', x, 175);
  doc.font('Helvetica').fontSize(10).text('\u2022 Created responsive landing pages for 5 clients', x, 192, { width: w });
  doc.font('Helvetica-Bold').fontSize(13).text('PROJECTS', x, 240);
  doc.font('Helvetica-Bold').fontSize(10.5).text('ChatterBox (Next.js, Socket.io, MongoDB)', x, 262, { width: w });
  doc.font('Helvetica').fontSize(10).text('\u2022 Real-time chat app with rooms, typing indicators and message history', x, 278, { width: w });
  doc.end();
}
single();
twoCol();
console.log('fixtures written');
