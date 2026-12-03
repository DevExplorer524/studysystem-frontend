const state = {
  data: null,
  tab: "today",
  selectedWeek: 1,
  selectedSubjectId: null,
  selectedLessonId: null,
  selectedAIModel: null,
  aiGenerating: false,
  pdfPage: 1,
  pdfZoom: 100,
  quizFilterSubject: "all",
  quizFilterScope: "all",
  activeQuiz: null,
  activeQuizAnswers: {},
  activeQuizResult: null,
};

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 3200);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  if (!res.ok) {
    let err = "حدث خطأ";
    try { const d = await res.json(); err = d.detail || err; } catch {}
    throw new Error(err);
  }
  return res.json();
}

async function loadBootstrap(keepSelection = true) {
  state.data = await api("/api/bootstrap");
  if (!keepSelection || !state.selectedSubjectId) {
    state.selectedSubjectId = state.data.curriculum.subjects[0]?.id || null;
  }
  if (!state.selectedAIModel && state.data.ai?.default_model_id) {
    state.selectedAIModel = state.data.ai.default_model_id;
  }
  updateAIBar();
  render();
}

function updateAIBar() {
  const ai = state.data.ai;
  const dot = document.getElementById("ai-dot");
  const lbl = document.getElementById("ai-label");
  const btn = document.getElementById("ai-toggle-btn");
  if (!ai.binary_ready || !ai.model_ready) {
    dot.className = "dot loading";
    lbl.textContent = "نموذج الـ AI المحلي قيد التحميل...";
    btn.textContent = "تحديث";
    btn.onclick = () => loadBootstrap(true);
    return;
  }
  if (ai.loading) {
    dot.className = "dot loading";
    lbl.textContent = `جاري تحميل ${ai.short_name || "النموذج"} على الرام...`;
    btn.textContent = "إيقاف";
    btn.onclick = stopAI;
    clearTimeout(updateAIBar._poll);
    updateAIBar._poll = setTimeout(() => loadBootstrap(true), 2500);
    return;
  }
  if (ai.running) {
    dot.className = "dot on";
    lbl.textContent = `AI المحلي شغال (${ai.short_name || "Qwen3.5"} بدون نت)`;
    btn.textContent = "إيقاف لتوفير الرام";
    btn.onclick = stopAI;
  } else {
    dot.className = "dot off";
    const chosen = (ai.models || []).find(m => m.id === (state.selectedAIModel || ai.default_model_id));
    lbl.textContent = `AI جاهز (${chosen ? chosen.short_name : (ai.short_name || "Qwen3.5")} – مطفي)`;
    btn.textContent = "تشغيل الـ AI";
    btn.onclick = () => startAI();
  }
}

function toggleAI() {
  if (!state.data?.ai) return;
  if (state.data.ai.running || state.data.ai.loading) stopAI();
  else startAI();
}

async function startAI(modelId = null) {
  const ai = state.data?.ai;
  const mid = modelId || state.selectedAIModel || ai?.default_model_id || "4b";
  state.selectedAIModel = mid;
  const btn = document.getElementById("ai-toggle-btn");
  btn.disabled = true;
  btn.textContent = "جاري تشغيل النموذج...";
  showToast(`جاري تحميل Qwen3.5-${mid.toUpperCase()} على الرام بدون نت...`);
  try {
    const res = await api("/api/ai/start", {
      method: "POST",
      body: JSON.stringify({ model_id: mid }),
    });
    if (res.status === "loading") {
      for (let i = 0; i < 24; i++) {
        await new Promise(r => setTimeout(r, 2500));
        await loadBootstrap(true);
        if (state.data?.ai?.running) break;
      }
    } else {
      await loadBootstrap(true);
    }
    if (state.data?.ai?.running) {
      showToast(`تم تشغيل ${state.data.ai.short_name} بنجاح!`);
    } else {
      showToast("النموذج لسه بيفتح في الخلفية...");
    }
  } catch (e) {
    showToast(e.message);
  } finally {
    btn.disabled = false;
  }
}

async function stopAI() {
  await api("/api/ai/stop", { method: "POST" });
  await loadBootstrap(true);
  showToast("تم إيقاف الـ AI وتوفير الرام.");
}

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".tab-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  render();
}

function subjMeta(sid) {
  return state.data.curriculum.subjects.find(s => s.id === sid) || { name: sid, color: "#475569", tier: "light" };
}

function findLesson(sid, lid) {
  const s = state.data.curriculum.subjects.find(x => x.id === sid);
  if (!s) return null;
  for (const u of s.units) {
    for (const l of u.lessons) {
      if (l.id === lid) return { subject: s, unit: u, lesson: l };
    }
  }
  return null;
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getActiveDay() {
  const days = state.data.schedule.days;
  const iso = todayISO();
  return days.find(d => d.date === iso) || days[0];
}

function exitAdvice(exitVal, dayObj) {
  if (dayObj.rest) return "يوم الثلاثاء مضغوط (مدرسة + ساينس + نادي لـ 6:30 م + واجب عربي) — مفيش أي مراجعة إضافية النهاردة، التزمي بالواجب وارتاحي!";
  if (dayObj.type.includes("إجازة")) return "النهاردة إجازة مدرسة: وزعي مهام المراجعة بهدوء على فترات بعد الظهر والمساء مع فواصل راحة.";
  if (exitVal === "11:00") return "خروج بدري (11:00 ص) ✨: ارجعي اتغدي وارتاحي ساعة، وابدأي أول مهمة مراجعة من 12:30 م عشان تخلصي بدري وتفضي بالليل!";
  if (exitVal === "12:00") return "خروج وسط (12:00 م) 🔵: غدا وراحة لحد 1:30 م، تقدري تبدأي الجزء الخفيف قبل دروس العصر وتكملي الباقي بعد الدرس.";
  if (exitVal === "14:00") return "خروج متأخر (2:00 م) 🟠: ارتاحي شوية أو روحي للدرس مباشرة لو عندك درس، وخلي مهام المراجعة في المساء بالراحة (ولو تعبانة انقلي مهمة خفيفة لليوم الفاضي).";
  return "اختاري ساعة خروجك من المدرسة النهاردة عشان أرتبلك وقت اليوم!";
}

async function setSchoolExit(dayDate, val) {
  await api("/api/progress/school_exit", {
    method: "POST",
    body: JSON.stringify({ date: dayDate, exit_time: val }),
  });
  state.data.progress.school_exits[dayDate] = val;
  render();
}

async function toggleTask(taskId, checked) {
  await api("/api/progress/task", {
    method: "POST",
    body: JSON.stringify({ task_id: taskId, done: checked }),
  });
  if (checked) state.data.progress.completed_tasks[taskId] = "done";
  else delete state.data.progress.completed_tasks[taskId];
  render();
}

async function moveTask(taskId, toDayIndex) {
  if (!toDayIndex) return;
  await api("/api/schedule/move", {
    method: "POST",
    body: JSON.stringify({ task_id: taskId, to_day_index: Number(toDayIndex) }),
  });
  await loadBootstrap(true);
  showToast("تم نقل المهمة بنجاح!");
}

function openLesson(subjectId, lessonId) {
  state.selectedSubjectId = subjectId;
  state.selectedLessonId = lessonId;
  const info = findLesson(subjectId, lessonId);
  state.pdfPage = info?.lesson?.book_pages?.[0] || 1;
  state.tab = "subjects";
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === "subjects"));
  render();
}

function render() {
  const root = document.getElementById("main-content");
  if (!state.data) return;
  if (state.tab === "today") root.innerHTML = renderTodayAndPlan();
  else if (state.tab === "subjects") root.innerHTML = renderSubjectsTab();
  else if (state.tab === "quizzes") root.innerHTML = renderQuizzesTab();
  else if (state.tab === "ai") root.innerHTML = renderAIStudioTab();
  else if (state.tab === "manage") root.innerHTML = renderManageTab();
  bindVideoEvents();
}

function renderTodayAndPlan() {
  const days = state.data.schedule.days;
  const comp = state.data.progress.completed_tasks || {};
  const allTasks = days.flatMap(d => d.tasks);
  const doneCount = allTasks.filter(t => comp[t.id]).length;
  const totalPct = allTasks.length ? Math.round(doneCount * 100 / allTasks.length) : 0;

  const activeDay = getActiveDay();
  const isBeforeStart = todayISO() < state.data.schedule.start_date;
  const exitVal = state.data.progress.school_exits?.[activeDay.date] || "12:00";

  const fixedHtml = activeDay.fixed.map(f => `<div class="pill" style="background:#eef2ff;color:#1e3a8a;margin:3px;">⏰ ${f}</div>`).join("");
  const todayTasksHtml = activeDay.rest
    ? `<div class="task-item" style="background:#f8fafc;justify-content:center;">🛌 <strong>الثلاثاء راحة تامة من المراجعة — الالتزام بواجب العربي فقط والنوم بدري</strong></div>`
    : activeDay.tasks.map(t => {
        const s = subjMeta(t.subject_id);
        const isDone = !!comp[t.id];
        return `
          <div class="task-item ${isDone ? 'done' : ''}">
            <div class="task-left">
              <input type="checkbox" class="task-check" ${isDone ? 'checked' : ''} onchange="toggleTask('${t.id}', this.checked)" />
              <div>
                <span class="pill" style="background:${s.color}20;color:${s.color};">${s.name}</span>
                <span class="task-title" style="margin-right:6px;">${t.title}</span>
              </div>
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              ${t.lesson_id ? `<button class="btn btn-sm btn-primary" onclick="openLesson('${t.subject_id}','${t.lesson_id}')">فتح الدرس (فيديو + كتاب + كويز)</button>` : ''}
            </div>
          </div>
        `;
      }).join("");

  const weekDays = days.filter(d => d.week === state.selectedWeek);
  const dayOptions = days.filter(d => !d.rest).map(d => `<option value="${d.day_index}">أ${d.week} – ${d.day_ar} (${d.date})</option>`).join("");

  const weekHtml = weekDays.map(d => {
    const isToday = d.date === todayISO();
    const dTasks = d.rest
      ? `<div style="color:#64748b;font-weight:700;padding:6px 0;">🛌 راحة من أي مراجعة إضافية — واجب العربي فقط</div>`
      : d.tasks.map(t => {
          const s = subjMeta(t.subject_id);
          const isDone = !!comp[t.id];
          return `
            <div class="task-item ${isDone ? 'done' : ''}">
              <div class="task-left">
                <input type="checkbox" class="task-check" ${isDone ? 'checked' : ''} onchange="toggleTask('${t.id}', this.checked)" />
                <div>
                  <span class="pill" style="background:${s.color}20;color:${s.color};">${s.name}</span>
                  <span class="task-title" style="margin-right:6px;">${t.title}</span>
                </div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                ${t.lesson_id ? `<button class="btn btn-sm btn-outline" onclick="openLesson('${t.subject_id}','${t.lesson_id}')">افتح الدرس</button>` : ''}
                <select style="width:auto;padding:4px 8px;font-size:12px;" onchange="moveTask('${t.id}', this.value)">
                  <option value="">نقل لـ...</option>
                  ${dayOptions}
                </select>
              </div>
            </div>
          `;
        }).join("");
    return `
      <div class="day-card ${isToday ? 'today' : ''} ${d.rest ? 'rest' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <div>
            <strong style="font-size:16px;">${d.day_ar}</strong>
            <span style="color:#64748b;font-size:13px;margin-right:6px;">${d.date}</span>
            ${isToday ? '<span class="pill" style="background:#dbeafe;color:#1d4ed8;">النهاردة</span>' : ''}
            <span class="pill" style="background:#f1f5f9;color:#334155;">${d.type} • صحيان ${d.wake}</span>
          </div>
          <div style="font-size:12px;color:#475569;">${d.fixed.join(" | ")}</div>
        </div>
        ${dTasks}
      </div>
    `;
  }).join("");

  return `
    <div class="grid-2">
      <div class="card">
        <h2>📌 ${isBeforeStart ? 'معاينة أول يوم في الخطة (تبدأ السبت 5 ديسمبر)' : 'مهام النهاردة'} — ${activeDay.day_ar} (${activeDay.date})</h2>
        <div style="margin-bottom:10px;">${fixedHtml}</div>
        ${!activeDay.type.includes("إجازة") && !activeDay.rest ? `
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;margin-bottom:12px;">
            <strong style="font-size:13px;">🏫 خرجتي من المدرسة الساعة كام النهاردة؟</strong>
            <div class="exit-switcher">
              <button class="exit-btn ${exitVal==='11:00'?'active':''}" onclick="setSchoolExit('${activeDay.date}','11:00')">11:00 ص (بدري)</button>
              <button class="exit-btn ${exitVal==='12:00'?'active':''}" onclick="setSchoolExit('${activeDay.date}','12:00')">12:00 م (وسط)</button>
              <button class="exit-btn ${exitVal==='14:00'?'active':''}" onclick="setSchoolExit('${activeDay.date}','14:00')">2:00 م (متأخر)</button>
            </div>
            <div style="font-size:13px;color:#1e3a8a;font-weight:600;">${exitAdvice(exitVal, activeDay)}</div>
          </div>
        ` : `<div style="font-size:13px;color:#065f46;font-weight:600;margin-bottom:10px;">${exitAdvice(exitVal, activeDay)}</div>`}
        ${todayTasksHtml}
      </div>

      <div class="card">
        <h2>📊 التقدم الكلي في الـ 5 أسابيع</h2>
        <div style="font-size:28px;font-weight:800;color:#1d4ed8;">${totalPct}% <span style="font-size:14px;color:#64748b;font-weight:600;">(${doneCount} من ${allTasks.length} مهمة مراجعة)</span></div>
        <div class="progress-bar"><div class="progress-fill" style="width:${totalPct}%"></div></div>
        <div style="margin-top:16px;">
          <h3>ملخص إنجاز المواد:</h3>
          ${state.data.curriculum.subjects.map(s => {
            const st = allTasks.filter(t => t.subject_id === s.id);
            const sd = st.filter(t => comp[t.id]).length;
            const sp = st.length ? Math.round(sd * 100 / st.length) : 0;
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;font-size:13px;">
                <span style="font-weight:700;min-width:160px;">${s.name}</span>
                <div class="progress-bar" style="flex:1;margin:0 10px;height:8px;"><div class="progress-fill" style="width:${sp}%;background:${s.color};"></div></div>
                <span style="min-width:52px;text-align:left;color:#475569;font-weight:700;">${sd}/${st.length}</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    </div>

    <div class="card">
      <h2>🗓️ جدول الـ 5 أسابيع كاملة (تقدري تعدّلي أو تنقلي أي مهمة)</h2>
      <div class="week-tabs">
        ${[1,2,3,4,5].map(w => `<button class="week-pill ${state.selectedWeek===w?'active':''}" onclick="state.selectedWeek=${w};render();">الأسبوع ${w}</button>`).join("")}
      </div>
      ${weekHtml}
    </div>
  `;
}

function renderSubjectsTab() {
  const subjects = state.data.curriculum.subjects;
  const selSubj = subjects.find(s => s.id === state.selectedSubjectId) || subjects[0];

  if (state.selectedLessonId) {
    const info = findLesson(selSubj.id, state.selectedLessonId);
    if (info) return renderLessonWorkspace(info.subject, info.unit, info.lesson);
  }

  const cardsHtml = subjects.map(s => {
    const totalLessons = s.units.reduce((a, u) => a + u.lessons.length, 0);
    return `
      <div class="subj-card" onclick="state.selectedSubjectId='${s.id}';state.selectedLessonId=null;render();" style="border-top:4px solid ${s.color};${s.id===selSubj.id?'box-shadow:0 0 0 3px '+s.color+'30;':''}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:16px;">${s.name}</strong>
          <span class="pill" style="background:${s.color}18;color:${s.color};">ترتيب #${s.rank}</span>
        </div>
        <div style="font-size:12.5px;color:#64748b;margin-top:6px;">${s.units.length} وحدات/أقسام • ${totalLessons} درس</div>
      </div>
    `;
  }).join("");

  const quizzes = state.data.quizzes;
  const unitsHtml = selSubj.units.map(u => {
    const unitQuiz = quizzes.find(q => q.unit_id === u.id && q.scope === "unit");
    const lessonsHtml = u.lessons.map(l => {
      const vids = state.data.videos[l.id] || [];
      const steps = state.data.progress.lesson_steps?.[l.id] || {};
      const lQuiz = quizzes.find(q => q.lesson_id === l.id && q.scope === "lesson");
      return `
        <div class="lesson-row">
          <div>
            <strong style="font-size:14.5px;">${l.title}</strong>
            <div style="font-size:12px;color:#64748b;margin-top:2px;">
              ${l.parts.length} أجزاء • صفحات ${l.book_pages[0]}–${l.book_pages[1]}
              • 🎬 ${vids.length} فيديو
              ${steps.video_done ? ' • <span style="color:#059669;">✅ الفيديو</span>' : ''}
              ${steps.pdf_done ? ' • <span style="color:#059669;">✅ الكتاب</span>' : ''}
              ${steps.lesson_quiz_done ? ' • <span style="color:#059669;">✅ الكويز</span>' : ''}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${lQuiz ? `<button class="btn btn-sm btn-outline" onclick="openQuiz('${lQuiz.id}')">كويز الدرس</button>` : ''}
            <button class="btn btn-sm btn-primary" onclick="openLesson('${selSubj.id}','${l.id}')">فتح الدرس</button>
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="unit-box">
        <div class="unit-header">
          <strong style="font-size:15.5px;">${u.title}</strong>
          <div style="display:flex;gap:6px;">
            ${unitQuiz ? `<button class="btn btn-sm btn-success" onclick="openQuiz('${unitQuiz.id}')">🏆 كويز الوحدة كاملة</button>` : ''}
            <button class="btn btn-sm btn-outline" onclick="quickGenerateAI('${selSubj.id}','${u.id}',null,null,'unit')">✨ توليد كويز وحدة بالـ AI</button>
          </div>
        </div>
        ${lessonsHtml}
      </div>
    `;
  }).join("");

  return `
    <div class="subj-grid" style="margin-bottom:18px;">${cardsHtml}</div>
    <div class="card">
      <h2>📖 ${selSubj.name} — الوحدات والدروس</h2>
      ${unitsHtml}
    </div>
  `;
}

function renderLessonWorkspace(subj, unit, lesson) {
  const vids = state.data.videos[lesson.id] || [];
  const steps = state.data.progress.lesson_steps?.[lesson.id] || {};
  const partsDoneCount = lesson.parts.filter(p => steps[p.id]).length;
  const quizzes = state.data.quizzes;
  const lessonQuizzes = quizzes.filter(q => q.lesson_id === lesson.id && q.scope === "lesson");

  const startP = lesson.book_pages[0];
  const endP = lesson.book_pages[1];
  if (state.pdfPage < startP || state.pdfPage > endP) state.pdfPage = startP;

  const videoSection = vids.length
    ? vids.map((v, idx) => {
        const vp = state.data.progress.video_progress?.[v.id] || {};
        return `
          <div style="border:1.5px solid #e2e8f0;border-radius:12px;padding:12px;margin-bottom:12px;background:#f8fafc;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
              <strong>🎬 ${v.title} (${v.size_mb} MB)</strong>
              <label style="font-size:13px;font-weight:700;display:flex;align-items:center;gap:5px;cursor:pointer;">
                <input type="checkbox" ${vp.watched ? 'checked' : ''} onchange="markVideoWatched('${v.id}','${lesson.id}',this.checked)" /> تمت المشاهدة ✅
              </label>
            </div>
            <video controls preload="metadata" data-vid="${v.id}" data-lid="${lesson.id}" data-start="${vp.position_sec || 0}" src="/api/video/stream?path=${encodeURIComponent(v.path)}"></video>
          </div>
        `;
      }).join("")
    : `<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:14px;color:#92400e;font-weight:700;">
         لم يُربط فيديو لهذا الدرس بعد — تقدري تحمّليه أو تعملي Import من النموذج بالأسفل أو من تبويب الاستيراد.
       </div>`;

  const partsHtml = lesson.parts.map(p => {
    const pq = quizzes.filter(q => q.part_id === p.id);
    const done = !!steps[p.id];
    return `
      <div class="part-card">
        <div style="display:flex;align-items:center;gap:8px;flex:1;">
          <input type="checkbox" class="task-check" ${done ? 'checked' : ''} onchange="toggleLessonStep('${lesson.id}','${p.id}',this.checked)" />
          <div>
            <strong>${p.title}</strong>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${pq.map(q => `<button class="btn btn-sm btn-primary" onclick="openQuiz('${q.id}')">🧩 ${q.ai_generated ? 'كويز AI' : 'كويز الجزء'}</button>`).join("")}
          <button class="btn btn-sm btn-outline" onclick="quickGenerateAI('${subj.id}','${unit.id}','${lesson.id}','${p.id}','part')">✨ كويز AI على الجزء</button>
        </div>
      </div>
    `;
  }).join("");

  const extraHtml = (lesson.extra_files || []).map(f => {
    const fname = f.split(/[\\/]/).pop();
    return `<a class="btn btn-sm btn-outline" target="_blank" href="/api/extra_file?path=${encodeURIComponent(f)}">📄 ${fname}</a>`;
  }).join(" ");

  return `
    <div style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
      <button class="btn btn-outline" onclick="state.selectedLessonId=null;render();">← رجوع لدروس ${subj.name}</button>
      <div style="font-weight:800;color:#475569;">${unit.title}</div>
    </div>

    <div class="card">
      <h2>📘 ${lesson.title}</h2>
      <div class="steps-strip">
        <div class="step-box ${steps.video_done ? 'ok' : ''}">
          <span>1. 🎬 مشاهدة الفيديو</span>
          <input type="checkbox" ${steps.video_done ? 'checked' : ''} onchange="toggleLessonStep('${lesson.id}','video_done',this.checked)" />
        </div>
        <div class="step-box ${steps.pdf_done ? 'ok' : ''}">
          <span>2. 📄 مراجعة الكتاب</span>
          <input type="checkbox" ${steps.pdf_done ? 'checked' : ''} onchange="toggleLessonStep('${lesson.id}','pdf_done',this.checked)" />
        </div>
        <div class="step-box ${partsDoneCount===lesson.parts.length ? 'ok' : ''}">
          <span>3. 🧩 أجزاء الدرس (${partsDoneCount}/${lesson.parts.length})</span>
        </div>
        <div class="step-box ${steps.lesson_quiz_done ? 'ok' : ''}">
          <span>4. 🏆 كويز الدرس كامل</span>
          <input type="checkbox" ${steps.lesson_quiz_done ? 'checked' : ''} onchange="toggleLessonStep('${lesson.id}','lesson_quiz_done',this.checked)" />
        </div>
      </div>

      <div class="grid-2">
        <div>
          <h3>🎬 فيديوهات الدرس</h3>
          ${videoSection}
          <div style="border:1px dashed #94a3b8;border-radius:12px;padding:12px;margin-top:10px;background:#f8fafc;">
            <strong style="font-size:13px;">➕ استيراد فيديو جديد لهذا الدرس (مسار من الجهاز أو رابط يوتيوب):</strong>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
              <input type="text" id="imp-path-${lesson.id}" placeholder="مسار ملف MP4 (مثال: E:\\Videos\\lesson.mp4)" />
              <input type="text" id="imp-yt-${lesson.id}" placeholder="أو رابط يوتيوب للتحميل" />
            </div>
            <div style="display:flex;gap:8px;margin-top:8px;">
              <button class="btn btn-sm btn-outline" onclick="importLocalForLesson('${lesson.id}')">ربط ملف من الجهاز</button>
              <button class="btn btn-sm btn-primary" onclick="importYTForLesson('${subj.id}','${lesson.id}','${lesson.title.replace(/'/g,'')}')">تحميل من يوتيوب</button>
            </div>
          </div>

          <h3 style="margin-top:18px;">🧩 أجزاء الدرس وكويزات كل جزء</h3>
          ${partsHtml}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
            ${lessonQuizzes.map(q => `<button class="btn btn-success" onclick="openQuiz('${q.id}')">🏆 ${q.title}</button>`).join("")}
            <button class="btn btn-primary" onclick="quickGenerateAI('${subj.id}','${unit.id}','${lesson.id}',null,'lesson')">✨ توليد كويز AI على الدرس كامل</button>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
            <h3>📄 صفحات الكتاب (ص ${startP} – ${endP})</h3>
            <div>${extraHtml}</div>
          </div>
          ${subj.book ? `
            <div class="pdf-viewer-box">
              <div class="pdf-toolbar">
                <div style="display:flex;gap:6px;align-items:center;">
                  <button class="btn btn-sm btn-outline" onclick="changePdfPage(-1, ${startP}, ${endP})">السابق</button>
                  <span style="font-size:13px;font-weight:700;">صفحة ${state.pdfPage} / ${endP}</span>
                  <button class="btn btn-sm btn-outline" onclick="changePdfPage(1, ${startP}, ${endP})">التالي</button>
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <input type="number" min="${startP}" max="${endP}" value="${state.pdfPage}" style="width:74px;padding:4px 8px;" onchange="state.pdfPage=Math.min(${endP},Math.max(${startP},Number(this.value)));render();" />
                  <button class="btn btn-sm btn-outline" onclick="state.pdfZoom=Math.min(180,state.pdfZoom+20);render();">🔍+</button>
                  <button class="btn btn-sm btn-outline" onclick="state.pdfZoom=Math.max(60,state.pdfZoom-20);render();">🔍-</button>
                </div>
              </div>
              <div class="pdf-canvas-wrap">
                <img style="width:${state.pdfZoom}%;" src="/api/pdf/${subj.id}/page/${state.pdfPage}" alt="صفحة ${state.pdfPage}" />
              </div>
            </div>
          ` : `<div class="card">لم يتم رفع كتاب PDF لهذه المادة بعد.</div>`}
        </div>
      </div>
    </div>
  `;
}

function changePdfPage(delta, minP, maxP) {
  state.pdfPage = Math.min(maxP, Math.max(minP, state.pdfPage + delta));
  render();
}

async function toggleLessonStep(lid, step, done) {
  await api("/api/progress/lesson_step", { method: "POST", body: JSON.stringify({ lesson_id: lid, step, done }) });
  state.data.progress.lesson_steps[lid] = state.data.progress.lesson_steps[lid] || {};
  state.data.progress.lesson_steps[lid][step] = done;
  render();
}

async function markVideoWatched(vid, lid, watched) {
  const vEl = document.querySelector(`video[data-vid="${vid}"]`);
  const pos = vEl ? vEl.currentTime : 0;
  const dur = vEl ? vEl.duration || 0 : 0;
  await api("/api/progress/video", { method: "POST", body: JSON.stringify({ video_id: vid, lesson_id: lid, watched, position_sec: pos, duration_sec: dur }) });
  await loadBootstrap(true);
}

function bindVideoEvents() {
  document.querySelectorAll("video[data-vid]").forEach(v => {
    const startSec = Number(v.dataset.start || 0);
    if (startSec > 2) {
      v.addEventListener("loadedmetadata", () => { if (startSec < v.duration) v.currentTime = startSec; }, { once: true });
    }
    let lastSave = 0;
    v.addEventListener("timeupdate", () => {
      const now = Date.now();
      if (now - lastSave > 8000) {
        lastSave = now;
        api("/api/progress/video", {
          method: "POST",
          body: JSON.stringify({ video_id: v.dataset.vid, lesson_id: v.dataset.lid, position_sec: v.currentTime, duration_sec: v.duration || 0, watched: v.duration && (v.currentTime / v.duration > 0.9) }),
        }).catch(() => {});
      }
    });
  });
}

async function importLocalForLesson(lid) {
  const p = document.getElementById(`imp-path-${lid}`).value.trim();
  if (!p) return showToast("اكتبي مسار الفيديو على الجهاز الأول");
  try {
    await api("/api/videos/import_local", { method: "POST", body: JSON.stringify({ lesson_id: lid, path: p }) });
    await loadBootstrap(true);
    showToast("تم ربط الفيديو بالدرس بنجاح!");
  } catch (e) { showToast(e.message); }
}

async function importYTForLesson(sid, lid, title) {
  const url = document.getElementById(`imp-yt-${lid}`).value.trim();
  if (!url) return showToast("حطي رابط فيديو اليوتيوب الأول");
  try {
    await api("/api/videos/import_youtube", { method: "POST", body: JSON.stringify({ subject_id: sid, lesson_id: lid, url, title }) });
    showToast("بدأ تحميل الفيديو من يوتيوب في الخلفية — هيظهر هنا أول ما يخلص!");
  } catch (e) { showToast(e.message); }
}

function renderQuizzesTab() {
  const quizzes = state.data.quizzes.filter(q =>
    (state.quizFilterSubject === "all" || q.subject_id === state.quizFilterSubject) &&
    (state.quizFilterScope === "all" || q.scope === state.quizFilterScope)
  );
  const mistakes = state.data.progress.mistakes || [];
  const attempts = [...(state.data.progress.quiz_attempts || [])].reverse().slice(0, 8);

  return `
    <div class="grid-2">
      <div class="card">
        <h2>🧩 كل الكويزات (أجزاء الدروس + الدروس + الوحدات)</h2>
        <div style="display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
          <select style="width:auto;min-width:180px;" onchange="state.quizFilterSubject=this.value;render();">
            <option value="all">كل المواد</option>
            ${state.data.curriculum.subjects.map(s => `<option value="${s.id}" ${state.quizFilterSubject===s.id?'selected':''}>${s.name}</option>`).join("")}
          </select>
          <select style="width:auto;min-width:160px;" onchange="state.quizFilterScope=this.value;render();">
            <option value="all">كل المستويات</option>
            <option value="part" ${state.quizFilterScope==='part'?'selected':''}>كويزات أجزاء الدرس</option>
            <option value="lesson" ${state.quizFilterScope==='lesson'?'selected':''}>كويزات الدرس كامل</option>
            <option value="unit" ${state.quizFilterScope==='unit'?'selected':''}>كويزات الوحدة</option>
          </select>
        </div>
        ${quizzes.map(q => {
          const s = subjMeta(q.subject_id);
          return `
            <div class="task-item">
              <div>
                <span class="pill" style="background:${s.color}20;color:${s.color};">${s.name}</span>
                <span class="pill" style="background:#f1f5f9;color:#334155;">${q.scope === 'part' ? 'جزء درس' : (q.scope === 'lesson' ? 'درس كامل' : 'وحدة كاملة')}</span>
                <div class="task-title" dir="auto" style="margin-top:4px;">${q.title}</div>
                <div style="font-size:12px;color:#64748b;">${q.question_count} أسئلة</div>
              </div>
              <button class="btn btn-primary btn-sm" onclick="openQuiz('${q.id}')">ابدأ الكويز</button>
            </div>
          `;
        }).join("") || '<div style="color:#64748b;">لا توجد كويزات مطابقة — تقدري تولدي كويز بالذكاء الاصطناعي فوراً!</div>'}
      </div>

      <div>
        <div class="card">
          <h2>❌ بنك أخطائي (${mistakes.length})</h2>
          ${mistakes.map(m => `
            <div class="q-block" style="background:#fef2f2;border-color:#fecaca;">
              <div style="font-weight:700;font-size:13.5px;" dir="auto">${m.prompt}</div>
              <div style="font-size:12.5px;color:#991b1b;margin-top:4px;">إجابتك: ${m.your_last_answer}</div>
              <div style="font-size:12.5px;color:#065f46;font-weight:700;">الصحيحة: ${m.model_answer}</div>
              <button class="btn btn-sm btn-outline" style="margin-top:6px;" onclick="clearMistake('${m.question_id}')">فهمته وراجعته ✅</button>
            </div>
          `).join("") || '<div style="color:#059669;font-weight:700;">مفيش أخطاء مسجلة حالياً — عاش! 🌟</div>'}
        </div>

        <div class="card">
          <h2>📈 آخر محاولاتك</h2>
          ${attempts.map(a => `
            <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #f1f5f9;font-size:13px;">
              <span><strong>${a.title}</strong><br/><small style="color:#64748b;">${a.date}</small></span>
              <span class="pill" style="background:${a.pct>=70?'#dcfce7':'#fee2e2'};color:${a.pct>=70?'#166534':'#991b1b'};">${a.score}/${a.total} (${a.pct}%)</span>
            </div>
          `).join("") || '<div style="color:#64748b;">لم تحلّي كويزات بعد.</div>'}
        </div>
      </div>
    </div>
  `;
}

async function clearMistake(qid) {
  await api("/api/mistakes/clear", { method: "POST", body: JSON.stringify({ question_id: qid }) });
  state.data.progress.mistakes = state.data.progress.mistakes.filter(m => m.question_id !== qid);
  render();
}

async function openQuiz(quizId) {
  const q = await api(`/api/quiz/${quizId}`);
  state.activeQuiz = q;
  state.activeQuizAnswers = {};
  state.activeQuizResult = null;
  renderQuizModal();
  document.getElementById("quiz-modal").classList.remove("hidden");
}

function closeQuizModal() {
  document.getElementById("quiz-modal").classList.add("hidden");
  state.activeQuiz = null;
}

function renderQuizModal() {
  const body = document.getElementById("quiz-modal-body");
  const q = state.activeQuiz;
  if (!q) return;

  if (state.activeQuizResult) {
    const res = state.activeQuizResult;
    const subj = subjMeta(q.subject_id).name;
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h2>نتيجة الكويز: ${res.score} / ${res.total} (${res.pct}%)</h2>
        <button class="btn btn-outline btn-sm" onclick="closeQuizModal()">إغلاق</button>
      </div>
      ${res.results.map((r, i) => `
        <div class="q-block" style="background:${r.correct?'#f0fdf4':'#fef2f2'};border-color:${r.correct?'#86efac':'#fecaca'};">
          <div style="font-weight:800;" dir="auto">${i+1}. ${r.prompt}</div>
          <div style="font-size:13px;margin-top:5px;">إجابتك: <strong>${r.user_answer}</strong></div>
          <div style="font-size:13px;color:#065f46;">النموذجية: <strong>${r.model_answer}</strong></div>
          <div style="font-size:12.5px;color:#334155;margin-top:4px;">${r.feedback} ${r.graded_by==='local_ai'?'<span class="pill" style="background:#dbeafe;color:#1e40af;">تم التصحيح بالـ AI المحلي</span>':''}</div>
          ${!r.correct ? `<div id="exp-${r.question_id}" style="margin-top:8px;"><button class="btn btn-sm btn-primary" onclick="explainWrong('${r.question_id}', ${i}, '${subj.replace(/'/g,'')}')">🤖 اشرحلي ليه غلطت بالـ AI المحلي</button></div>` : ''}
        </div>
      `).join("")}
      <button class="btn btn-primary" onclick="closeQuizModal();loadBootstrap(true);">تم وحفظ الدرجة ✅</button>
    `;
    return;
  }

  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <h2>🧩 ${q.title}</h2>
      <button class="btn btn-outline btn-sm" onclick="closeQuizModal()">إلغاء</button>
    </div>
    ${q.questions.map((item, idx) => {
      let inputHtml = "";
      if (item.type === "mcq") {
        inputHtml = item.options.map((opt, oi) => `
          <label class="opt-label" dir="auto">
            <input type="radio" name="q_${item.id}" value="${oi}" onchange="state.activeQuizAnswers['${item.id}']=${oi}" />
            <span dir="auto">${opt}</span>
          </label>
        `).join("");
      } else if (item.type === "tf") {
        inputHtml = `
          <div style="display:flex;gap:10px;margin-top:8px;">
            <label class="opt-label" style="flex:1;"><input type="radio" name="q_${item.id}" onchange="state.activeQuizAnswers['${item.id}']=true" /> ✔ صح (True)</label>
            <label class="opt-label" style="flex:1;"><input type="radio" name="q_${item.id}" onchange="state.activeQuizAnswers['${item.id}']=false" /> ✘ خطأ (False)</label>
          </div>
        `;
      } else {
        inputHtml = `<textarea rows="2" dir="auto" style="margin-top:8px;" placeholder="اكتبي إجابتك هنا (الـ AI المحلي يصححها بالمعنى)..." oninput="state.activeQuizAnswers['${item.id}']=this.value"></textarea>`;
      }
      return `<div class="q-block"><div style="font-weight:800;" dir="auto">${idx+1}. ${item.prompt}</div>${inputHtml}</div>`;
    }).join("")}
    <div style="display:flex;gap:10px;justify-content:flex-end;">
      <button class="btn btn-success" id="submit-quiz-btn" onclick="submitActiveQuiz()">تصحيح وإرسال الإجابات ✅</button>
    </div>
  `;
}

async function submitActiveQuiz() {
  const btn = document.getElementById("submit-quiz-btn");
  btn.disabled = true;
  btn.textContent = "جاري التصحيح...";
  try {
    state.activeQuizResult = await api("/api/quiz/submit", {
      method: "POST",
      body: JSON.stringify({ quiz_id: state.activeQuiz.id, answers: state.activeQuizAnswers }),
    });
    renderQuizModal();
  } catch (e) {
    showToast(e.message);
    btn.disabled = false;
  }
}

async function explainWrong(qid, idx, subjName) {
  const r = state.activeQuizResult.results[idx];
  const box = document.getElementById(`exp-${qid}`);
  box.innerHTML = `<span style="color:#1d4ed8;font-weight:700;">🤖 الـ AI المحلي بيكتب الشرح...</span>`;
  try {
    const res = await api("/api/ai/explain", {
      method: "POST",
      body: JSON.stringify({ prompt: r.prompt, user_answer: r.user_answer, model_answer: r.model_answer, subject_name: subjName }),
    });
    box.innerHTML = `<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px;font-size:13px;"><strong>🤖 شرح المعلم المحلي:</strong><br/>${res.explanation}</div>`;
  } catch (e) {
    box.innerHTML = `<span style="color:#b91c1c;">${e.message}</span>`;
  }
}

function renderAIStudioTab() {
  const ai = state.data.ai;
  const models = ai.models || [];
  const chosenId = state.selectedAIModel || ai.default_model_id || "4b";
  const subjects = state.data.curriculum.subjects;
  const s0 = subjects[0];
  return `
    <div class="grid-2">
      <div class="card">
        <h2>🤖 حالة الذكاء الاصطناعي المحلي (بدون إنترنت)</h2>
        <p style="color:#475569;margin-bottom:12px;">يعمل محلياً 100% عبر <code>llama-server.exe</code> بدون نت — اختاري النموذج المناسب لحجم الرام المتاحة:</p>
        <div class="task-item">
          <span>ملف المحرك (<code>llama-server.exe</code>)</span>
          <strong>${ai.binary_ready ? '✅ جاهز' : '⏳ جاري التحميل'}</strong>
        </div>
        ${models.map(m => `
          <div class="task-item">
            <span><code>${m.short_name}</code> (${m.size_gb}) — ${m.id === '4b' ? 'سريع وخفيف' : 'دقة قصوى'}</span>
            <strong>${m.ready ? '✅ جاهز على الهارد' : '⏳ جاري التحميل'}</strong>
          </div>
        `).join("")}
        <div class="form-row" style="margin-top:12px;">
          <label>اختيار النموذج للتشغيل</label>
          <select id="ai-model-select" onchange="state.selectedAIModel=this.value;updateAIBar();">
            ${models.map(m => `<option value="${m.id}" ${chosenId === m.id ? 'selected' : ''} ${!m.ready ? 'disabled' : ''}>${m.label} ${m.ready ? '' : '(قيد التحميل)'}</option>`).join("")}
          </select>
        </div>
        <div class="task-item">
          <span>حالة التشغيل الآن</span>
          <strong>${ai.running ? `🟢 شغال (${ai.short_name} على بورت 8081)` : (ai.loading ? `🟡 جاري تحميل ${ai.short_name} على الرام...` : '⚪ مطفي')}</strong>
        </div>
        <div style="display:flex;gap:10px;margin-top:12px;">
          <button class="btn btn-primary" onclick="startAI(document.getElementById('ai-model-select')?.value)">تشغيل النموذج المختار</button>
          <button class="btn btn-outline" onclick="stopAI()">إيقاف وتوفير الرام</button>
        </div>
      </div>

      <div class="card">
        <h2>✨ مولّد الكويزات بالذكاء الاصطناعي</h2>
        <div class="form-row">
          <label>المادة</label>
          <select id="ai-subj" onchange="refreshAIUnits()">
            ${subjects.map(s => `<option value="${s.id}">${s.name}</option>`).join("")}
          </select>
        </div>
        <div class="form-row">
          <label>الوحدة</label>
          <select id="ai-unit" onchange="refreshAILessons()">
            ${s0.units.map(u => `<option value="${u.id}">${u.title}</option>`).join("")}
          </select>
        </div>
        <div class="form-row">
          <label>الدرس</label>
          <select id="ai-lesson" onchange="refreshAIParts()">
            <option value="">-- كل الوحدة --</option>
            ${s0.units[0].lessons.map(l => `<option value="${l.id}">${l.title}</option>`).join("")}
          </select>
        </div>
        <div class="form-row">
          <label>الجزء من الدرس</label>
          <select id="ai-part"><option value="">-- الدرس بالكامل --</option></select>
        </div>
        <div class="form-row">
          <label>عدد الأسئلة (2–8)</label>
          <input type="number" id="ai-count" value="4" min="2" max="8" />
        </div>
        <button class="btn btn-success" id="ai-gen-btn" onclick="runAIGenerator()">✨ إنشاء كويز جديد وحفظه</button>
      </div>
    </div>
  `;
}

function refreshAIUnits() {
  const sid = document.getElementById("ai-subj").value;
  const s = state.data.curriculum.subjects.find(x => x.id === sid);
  document.getElementById("ai-unit").innerHTML = s.units.map(u => `<option value="${u.id}">${u.title}</option>`).join("");
  refreshAILessons();
}
function refreshAILessons() {
  const sid = document.getElementById("ai-subj").value;
  const uid = document.getElementById("ai-unit").value;
  const s = state.data.curriculum.subjects.find(x => x.id === sid);
  const u = s.units.find(x => x.id === uid);
  document.getElementById("ai-lesson").innerHTML = `<option value="">-- كويز على الوحدة كاملة --</option>` + (u ? u.lessons.map(l => `<option value="${l.id}">${l.title}</option>`).join("") : "");
  refreshAIParts();
}
function refreshAIParts() {
  const sid = document.getElementById("ai-subj").value;
  const uid = document.getElementById("ai-unit").value;
  const lid = document.getElementById("ai-lesson").value;
  const s = state.data.curriculum.subjects.find(x => x.id === sid);
  const u = s?.units.find(x => x.id === uid);
  const l = u?.lessons.find(x => x.id === lid);
  document.getElementById("ai-part").innerHTML = `<option value="">-- الدرس بالكامل --</option>` + (l ? l.parts.map(p => `<option value="${p.id}">${p.title}</option>`).join("") : "");
}

async function runAIGenerator() {
  const sid = document.getElementById("ai-subj").value;
  const uid = document.getElementById("ai-unit").value;
  const lid = document.getElementById("ai-lesson").value || null;
  const pid = document.getElementById("ai-part").value || null;
  const count = Number(document.getElementById("ai-count").value || 4);
  const scope = pid ? "part" : (lid ? "lesson" : "unit");
  await quickGenerateAI(sid, uid, lid, pid, scope, count);
}

async function quickGenerateAI(sid, uid, lid, pid, scope, count = 4) {
  if (state.aiGenerating) {
    showToast("انتظري لحظة... الـ AI شغال على توليد الكويز الحالي.");
    return;
  }
  if (!state.data?.ai?.running) {
    showToast("شغّلي الـ AI المحلي الأول من الزر في الأعلى ثم اضغطي توليد الكويز.");
    return;
  }
  state.aiGenerating = true;
  const modal = document.getElementById("quiz-modal");
  const body = document.getElementById("quiz-modal-body");
  body.innerHTML = `
    <div style="text-align:center;padding:30px 16px;">
      <div style="font-size:38px;margin-bottom:10px;">🤖✨</div>
      <h2 style="margin-bottom:8px;">جاري قراءة صفحات الكتاب وتوليد كويز جديد...</h2>
      <p style="color:#475569;margin-bottom:14px;">الذكاء الاصطناعي المحلي (${state.data.ai.short_name || "Qwen3.5"}) بيجهز ${count} أسئلة متنوعة من المنهج وبيراجع إجاباتها (ياخد حوالي 20–45 ثانية).</p>
      <div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;max-width:340px;margin:0 auto;">
        <div style="width:65%;height:100%;background:#2563eb;border-radius:999px;animation:pulse 1.5s infinite;"></div>
      </div>
    </div>
  `;
  modal.classList.remove("hidden");
  try {
    const res = await api("/api/ai/generate_quiz", {
      method: "POST",
      body: JSON.stringify({ subject_id: sid, unit_id: uid, lesson_id: lid, part_id: pid, scope, count }),
    });
    await loadBootstrap(true);
    showToast(`تم توليد: ${res.title}`);
    await openQuiz(res.quiz_id);
  } catch (e) {
    body.innerHTML = `
      <div style="text-align:center;padding:24px;">
        <h2 style="color:#b91c1c;">تعذر توليد الكويز</h2>
        <p style="margin:10px 0 18px;color:#475569;">${e.message}</p>
        <button class="btn btn-outline" onclick="closeQuizModal()">إغلاق</button>
      </div>
    `;
    showToast(e.message);
  } finally {
    state.aiGenerating = false;
  }
}

function renderManageTab() {
  const subjects = state.data.curriculum.subjects;
  return `
    <div class="grid-2">
      <div class="card">
        <h2>🇩🇪 إضافة دروس الألماني (يملأ الخانات المحجوزة تلقائياً)</h2>
        <div class="form-row">
          <label>اسم الدرس (مثال: Lektion 1 – Begrüßung)</label>
          <input type="text" id="ger-title" placeholder="اكتبي اسم الدرس من فهرس كتابك" />
        </div>
        <div class="form-row">
          <label>أجزاء الدرس (كل جزء في سطر)</label>
          <textarea id="ger-parts" rows="3" placeholder="الجزء 1: الكلمات&#10;الجزء 2: القواعد والمواقف"></textarea>
        </div>
        <button class="btn btn-primary" onclick="addGermanLesson()">إضافة الدرس وجدولته ✅</button>
      </div>

      <div class="card">
        <h2>🎬 استيراد فيديوهات إضافية لأي درس</h2>
        <div class="form-row">
          <label>المادة</label>
          <select id="m-subj" onchange="refreshManageLessons()">
            ${subjects.map(s => `<option value="${s.id}">${s.name}</option>`).join("")}
          </select>
        </div>
        <div class="form-row">
          <label>الدرس</label>
          <select id="m-lesson"></select>
        </div>
        <div class="form-row">
          <label>عنوان الفيديو</label>
          <input type="text" id="m-title" placeholder="مثال: شرح الدرس – الجزء 1" />
        </div>
        <div class="form-row">
          <label>مسار ملف محلي على الجهاز (MP4)</label>
          <input type="text" id="m-path" placeholder="E:\Videos\my_lesson.mp4" />
        </div>
        <button class="btn btn-outline" onclick="importManageLocal()">ربط ملف محلي</button>
        <hr style="margin:14px 0;border:none;border-top:1px solid #e2e8f0;" />
        <div class="form-row">
          <label>أو رابط فيديو يوتيوب للتحميل التلقائي</label>
          <input type="text" id="m-yt" placeholder="https://www.youtube.com/watch?v=..." />
        </div>
        <button class="btn btn-primary" onclick="importManageYT()">تحميل من يوتيوب</button>
      </div>
    </div>
  `;
}

function refreshManageLessons() {
  const sid = document.getElementById("m-subj")?.value;
  const s = state.data.curriculum.subjects.find(x => x.id === sid);
  const el = document.getElementById("m-lesson");
  if (!el || !s) return;
  el.innerHTML = s.units.flatMap(u => u.lessons.map(l => `<option value="${l.id}">${u.title} ← ${l.title}</option>`)).join("");
}

async function addGermanLesson() {
  const title = document.getElementById("ger-title").value.trim();
  const parts = document.getElementById("ger-parts").value.split("\n").map(x => x.trim()).filter(Boolean);
  if (!title) return showToast("اكتبي اسم الدرس الأول");
  const res = await api("/api/german/add_lesson", { method: "POST", body: JSON.stringify({ title, parts }) });
  await loadBootstrap(true);
  showToast(res.scheduled ? "تم إضافة الدرس ووضعه في أول خانة ألماني محجوزة!" : "تم إضافة الدرس إلى مادة الألماني!");
}

async function importManageLocal() {
  const lid = document.getElementById("m-lesson").value;
  const path = document.getElementById("m-path").value.trim();
  const title = document.getElementById("m-title").value.trim();
  if (!path) return showToast("اكتبي مسار الفيديو");
  try {
    await api("/api/videos/import_local", { method: "POST", body: JSON.stringify({ lesson_id: lid, path, title }) });
    await loadBootstrap(true);
    showToast("تم ربط الفيديو بنجاح!");
  } catch (e) { showToast(e.message); }
}

async function importManageYT() {
  const sid = document.getElementById("m-subj").value;
  const lid = document.getElementById("m-lesson").value;
  const url = document.getElementById("m-yt").value.trim();
  const title = document.getElementById("m-title").value.trim() || "فيديو مستورد";
  if (!url) return showToast("اكتبي رابط اليوتيوب");
  try {
    await api("/api/videos/import_youtube", { method: "POST", body: JSON.stringify({ subject_id: sid, lesson_id: lid, url, title }) });
    showToast("بدأ التحميل من يوتيوب في الخلفية!");
  } catch (e) { showToast(e.message); }
}

const origRender = render;
render = function() {
  origRender();
  if (state.tab === "manage") refreshManageLessons();
};

loadBootstrap(false);
