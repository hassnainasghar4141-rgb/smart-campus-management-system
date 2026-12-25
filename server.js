const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const app = express();
const DB_PATH = path.join(__dirname, 'campus.sqlite');
let db;

function saveDb() {
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}
function run(sql, params=[]) { db.run(sql, params); saveDb(); }
function all(sql, params=[]) {
  const stmt=db.prepare(sql); stmt.bind(params); const rows=[];
  while(stmt.step()) rows.push(stmt.getAsObject());
  stmt.free(); return rows;
}
function one(sql, params=[]) { return all(sql,params)[0] || null; }
function id() { return Number(db.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] || 0); }
function safeUser(u) { return {id:u.id,name:u.name,email:u.email,role:u.role,department:u.department,studentId:u.student_id}; }
function auth(req,res,next){ if(!req.session.user) return res.status(401).json({error:'Please sign in to continue.'}); next(); }
function role(...roles){ return (req,res,next)=>{ if(!req.session.user || !roles.includes(req.session.user.role)) return res.status(403).json({error:'You do not have permission for this action.'}); next(); }; }

(async()=>{
 const SQL=await initSqlJs();
 db=fs.existsSync(DB_PATH)?new SQL.Database(fs.readFileSync(DB_PATH)):new SQL.Database();
 db.run('PRAGMA foreign_keys = ON');
 db.run(`
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('student','faculty','admin')),department TEXT DEFAULT 'Software Engineering',student_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS courses(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT UNIQUE NOT NULL,title TEXT NOT NULL,instructor TEXT NOT NULL,semester TEXT NOT NULL,credits INTEGER DEFAULT 3,schedule TEXT DEFAULT 'To be announced');
 CREATE TABLE IF NOT EXISTS enrollments(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,course_id INTEGER NOT NULL,UNIQUE(user_id,course_id),FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,FOREIGN KEY(course_id) REFERENCES courses(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS attendance(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,course_id INTEGER NOT NULL,date TEXT NOT NULL,status TEXT NOT NULL,UNIQUE(user_id,course_id,date),FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS assignments(id INTEGER PRIMARY KEY AUTOINCREMENT,course_id INTEGER NOT NULL,title TEXT NOT NULL,description TEXT,due_date TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY AUTOINCREMENT,assignment_id INTEGER NOT NULL,user_id INTEGER NOT NULL,submission_text TEXT,submitted_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(assignment_id,user_id));
 CREATE TABLE IF NOT EXISTS grades(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,course_id INTEGER NOT NULL,assessment TEXT NOT NULL,score REAL NOT NULL,total REAL NOT NULL);
 CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,body TEXT NOT NULL,audience TEXT DEFAULT 'All',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 `);
 if(!one('SELECT id FROM users LIMIT 1')){
   const hash=bcrypt.hashSync('Campus@123',10);
   const insertUser=(name,email,role,department,student_id)=>{db.run('INSERT INTO users(name,email,password,role,department,student_id) VALUES(?,?,?,?,?,?)',[name,email,hash,role,department,student_id]);};
   insertUser('Ayesha Malik','admin@campus.edu','admin','Administration','ADM-001');
   insertUser('Hassan Asghar','student@campus.edu','student','Software Engineering','SE-2026-014');
   insertUser('Dr. Sara Ahmed','faculty@campus.edu','faculty','Software Engineering','FAC-014');
   const courses=[
    ['SE301','Software Design & Architecture','Dr. Sara Ahmed','Semester 5',3,'Mon 10:00 AM · Room 204'],
    ['SE305','Web Engineering','Mr. Ali Raza','Semester 5',3,'Tue 11:30 AM · Lab 3'],
    ['CS302','Database Systems','Ms. Hina Noor','Semester 5',3,'Wed 09:00 AM · Room 108'],
    ['SE307','Software Quality Engineering','Dr. Sara Ahmed','Semester 5',3,'Thu 01:00 PM · Room 210']
   ];
   courses.forEach(c=>db.run('INSERT INTO courses(code,title,instructor,semester,credits,schedule) VALUES(?,?,?,?,?,?)',c));
   [1,2,3,4].forEach(cid=>db.run('INSERT INTO enrollments(user_id,course_id) VALUES(2,?)',[cid]));
   db.run('INSERT INTO announcements(title,body,audience) VALUES(?,?,?)',['Welcome to Smart Campus','Your campus portal is live. Explore courses, attendance, assignments and academic progress from one place.','All']);
   db.run('INSERT INTO announcements(title,body,audience) VALUES(?,?,?)',['Mid-semester assessment update','The assessment timetable will be shared by your department soon.','Students']);
   db.run('INSERT INTO assignments(course_id,title,description,due_date) VALUES(?,?,?,?)',[2,'Responsive Portfolio Website','Build a responsive portfolio using HTML, CSS and JavaScript.','2027-01-15']);
   db.run('INSERT INTO assignments(course_id,title,description,due_date) VALUES(?,?,?,?)',[3,'Database Normalization','Explain 1NF, 2NF and 3NF with examples.','2027-01-20']);
   ['2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-19'].forEach((d,i)=>[1,2,3,4].forEach(cid=>db.run('INSERT INTO attendance(user_id,course_id,date,status) VALUES(2,?,?,?)',[cid,d,(i+cid)%5===0?'Absent':'Present'])));
   [[1,'Quiz 1',8,10],[2,'Mid Project',17,20],[3,'Quiz 1',9,10],[4,'Assignment 1',18,20]].forEach(g=>db.run('INSERT INTO grades(user_id,course_id,assessment,score,total) VALUES(2,?,?,?,?)',g));
   saveDb();
 }
 app.use(express.json({limit:'2mb'}));
 app.use(express.urlencoded({extended:true}));
 app.use(session({secret:process.env.SESSION_SECRET||'smart-campus-dev-secret-change-before-deploy',resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:false,maxAge:8*60*60*1000}}));
 app.use(express.static(path.join(__dirname,'public')));

 app.post('/api/register',(req,res)=>{
  const {name,email,password,department,role:requestedRole}=req.body;
  const accountRole=requestedRole==='faculty'?'faculty':'student';
  if(!name?.trim()||!email?.trim()||!password||password.length<8) return res.status(400).json({error:'Please enter your name, valid email and a password of at least 8 characters.'});
  try{
   db.run('INSERT INTO users(name,email,password,role,department,student_id) VALUES(?,?,?,?,?,?)',[name.trim(),email.trim().toLowerCase(),bcrypt.hashSync(password,10),accountRole,department||'Software Engineering',(accountRole==='faculty'?'FAC-':'STU-')+Date.now().toString().slice(-6)]);
   saveDb(); const u=one('SELECT * FROM users WHERE id=last_insert_rowid()'); req.session.user=safeUser(u); res.json({user:req.session.user});
  }catch(err){console.error('Registration error:',err.message);res.status(409).json({error:err.message.includes('UNIQUE')?'An account with this email already exists.':'Account could not be created. Please check the server terminal for details.'});}
 });
 app.post('/api/login',(req,res)=>{
  const u=one('SELECT * FROM users WHERE email=?',[String(req.body.email||'').trim().toLowerCase()]);
  if(!u||!bcrypt.compareSync(req.body.password||'',u.password)) return res.status(401).json({error:'Incorrect email or password.'});
  if(req.body.role && req.body.role!==u.role) return res.status(403).json({error:'This account belongs to a different portal. Select the correct account type.'});
  req.session.user=safeUser(u);res.json({user:req.session.user});
 });
 app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
 app.get('/api/me',(req,res)=>res.json({user:req.session.user||null}));

 app.get('/api/dashboard',auth,(req,res)=>{
  const u=req.session.user;
  const courses=u.role==='student'?all('SELECT c.* FROM courses c JOIN enrollments e ON e.course_id=c.id WHERE e.user_id=?',[u.id]):all('SELECT * FROM courses');
  const attendance=u.role==='student'?one("SELECT COUNT(*) total,SUM(CASE WHEN status='Present' THEN 1 ELSE 0 END) present FROM attendance WHERE user_id=?",[u.id]):{total:0,present:0};
  const assignments=all('SELECT a.*,c.code,c.title course_title FROM assignments a JOIN courses c ON c.id=a.course_id ORDER BY a.due_date LIMIT 6');
  const announcements=all('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 5');
  const grades=u.role==='student'?all('SELECT * FROM grades WHERE user_id=? ORDER BY id DESC LIMIT 5',[u.id]):[];
  res.json({stats:{courses:courses.length,attendanceRate:attendance.total?Math.round((attendance.present||0)/attendance.total*100):0,pendingAssignments:assignments.length,grades:grades.length},courses,assignments,announcements,grades});
 });
 app.get('/api/courses',auth,(req,res)=>{
  const courses=req.session.user.role==='student'?all('SELECT c.*,EXISTS(SELECT 1 FROM enrollments e WHERE e.course_id=c.id AND e.user_id=?) enrolled FROM courses c',[req.session.user.id]):all('SELECT c.*,1 enrolled FROM courses c');
  res.json({courses});
 });
 app.post('/api/courses/:id/enroll',auth,role('student'),(req,res)=>{try{run('INSERT INTO enrollments(user_id,course_id) VALUES(?,?)',[req.session.user.id,Number(req.params.id)]);res.json({ok:true});}catch(e){res.status(409).json({error:'Already enrolled or course unavailable.'});}});
 app.get('/api/attendance',auth,(req,res)=>res.json({attendance:req.session.user.role==='student'?all('SELECT a.*,c.code,c.title FROM attendance a JOIN courses c ON c.id=a.course_id WHERE a.user_id=? ORDER BY date DESC',[req.session.user.id]):all('SELECT a.*,c.code,c.title,u.name student_name FROM attendance a JOIN courses c ON c.id=a.course_id JOIN users u ON u.id=a.user_id ORDER BY date DESC LIMIT 100')}));
 app.get('/api/assignments',auth,(req,res)=>res.json({assignments:all('SELECT a.*,c.code,c.title course_title,EXISTS(SELECT 1 FROM submissions s WHERE s.assignment_id=a.id AND s.user_id=?) submitted FROM assignments a JOIN courses c ON c.id=a.course_id ORDER BY a.due_date',[req.session.user.id])}));
 app.post('/api/assignments/:id/submit',auth,role('student'),(req,res)=>{const txt=(req.body.submissionText||'').trim();if(!txt)return res.status(400).json({error:'Please enter submission text or a project URL.'});try{run('INSERT INTO submissions(assignment_id,user_id,submission_text) VALUES(?,?,?)',[Number(req.params.id),req.session.user.id,txt]);res.json({ok:true});}catch(e){res.status(409).json({error:'This assignment has already been submitted.'});}});
 app.get('/api/grades',auth,(req,res)=>res.json({grades:req.session.user.role==='student'?all('SELECT g.*,c.code,c.title FROM grades g JOIN courses c ON c.id=g.course_id WHERE g.user_id=? ORDER BY g.id DESC',[req.session.user.id]):all('SELECT g.*,c.code,c.title,u.name student_name FROM grades g JOIN courses c ON c.id=g.course_id JOIN users u ON u.id=g.user_id ORDER BY g.id DESC')}));
 app.get('/api/announcements',auth,(req,res)=>res.json({announcements:all("SELECT * FROM announcements WHERE audience IN ('All',?) ORDER BY created_at DESC",[req.session.user.role==='student'?'Students':req.session.user.role==='faculty'?'Faculty':'Admin'])}));
 app.post('/api/announcements',auth,role('admin','faculty'),(req,res)=>{const {title,body,audience}=req.body;if(!title||!body)return res.status(400).json({error:'Title and message are required.'});run('INSERT INTO announcements(title,body,audience) VALUES(?,?,?)',[title,body,audience||'All']);res.json({ok:true});});

 // Admin-only account management. Admin accounts cannot be self-registered or deleted through this endpoint.
 app.get('/api/admin/users',auth,role('admin'),(req,res)=>res.json({users:all("SELECT id,name,email,role,department,student_id,created_at FROM users WHERE role!='admin' ORDER BY role,name")}));
 app.post('/api/admin/users',auth,role('admin'),(req,res)=>{
  const {name,email,password,role:accountRole,department}=req.body;
  if(!name?.trim()||!email?.trim()||!password||password.length<8||!['student','faculty'].includes(accountRole))return res.status(400).json({error:'Provide name, email, password (8+ characters), and choose Student or Faculty.'});
  try{db.run('INSERT INTO users(name,email,password,role,department,student_id) VALUES(?,?,?,?,?,?)',[name.trim(),email.trim().toLowerCase(),bcrypt.hashSync(password,10),accountRole,department||'Software Engineering',(accountRole==='faculty'?'FAC-':'STU-')+Date.now().toString().slice(-6)]);saveDb();res.json({ok:true});}
  catch(e){res.status(409).json({error:e.message.includes('UNIQUE')?'This email is already registered.':'Could not create account.'});}
 });
 app.delete('/api/admin/users/:id',auth,role('admin'),(req,res)=>{
  const target=one('SELECT * FROM users WHERE id=?',[Number(req.params.id)]);
  if(!target||target.role==='admin')return res.status(404).json({error:'Account not found or cannot be removed.'});
  db.run('DELETE FROM users WHERE id=?',[target.id]);saveDb();res.json({ok:true});
 });
 app.get('/api/admin/overview',auth,role('admin'),(req,res)=>res.json({students:one("SELECT COUNT(*) n FROM users WHERE role='student'").n,faculty:one("SELECT COUNT(*) n FROM users WHERE role='faculty'").n,courses:one('SELECT COUNT(*) n FROM courses').n,assignments:one('SELECT COUNT(*) n FROM assignments').n,users:all('SELECT id,name,email,role,department,student_id FROM users ORDER BY id DESC')}));
 app.use('/api',(req,res)=>res.status(404).json({error:'API endpoint not found.'}));
 app.listen(process.env.PORT||3000,()=>console.log('Smart Campus v2 running at http://localhost:'+(process.env.PORT||3000)));
})().catch(err=>{console.error('Startup failed:',err);process.exit(1);});
