const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));

const DEFAULT_STATE = {
  profile: {},
  modules: {},
  quizzes: {},
  meetings: {},
  pre: false,
  post: false,
  evaluation: false,
  inscriptions: [],
  tests: { pre: [], post: [] },
  evals: []
};

const storedState = localStorage.getItem("tdi_state_v9") || localStorage.getItem("tdi_state_v8");
const state = storedState ? JSON.parse(storedState) : JSON.parse(JSON.stringify(DEFAULT_STATE));

function save() {
  localStorage.setItem("tdi_state_v9", JSON.stringify(state));
  renderAll();
}

function sendToSheets(tipo, payload) {
  if (typeof TDI_CONFIG === "undefined" || !TDI_CONFIG.googleAppsScriptURL) return;
  fetch(TDI_CONFIG.googleAppsScriptURL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tipo, ...payload })
  }).catch(() => {});
}

function toggleNav() {
  $("#mainNav")?.classList.toggle("open");
  $("#drawerBackdrop")?.classList.toggle("open");
}

function closeNav() {
  $("#mainNav")?.classList.remove("open");
  $("#drawerBackdrop")?.classList.remove("open");
}

function normalizeEmail(email) {
  return (email || "").trim().toLowerCase();
}

function openModal(html) {
  if (!$("#modalContent") || !$("#modal")) return;
  $("#modalContent").innerHTML = html;
  $("#modal").classList.add("open");
}

function closeModal() {
  $("#modal")?.classList.remove("open");
}

function openProfile() {
  openModal(`
    <h2>Perfil do participante</h2>
    <p>Informe seus dados para aparecerem no certificado.</p>
    <label>Nome completo<input id="pname" value="${state.profile.nome || ""}"></label>
    <label>CPF<input id="pcpf" value="${state.profile.cpf || ""}"></label>
    <button onclick="saveProfile()">Salvar perfil</button>
  `);
}

function saveProfile() {
  state.profile.nome = $("#pname").value || "Participante";
  state.profile.cpf = $("#pcpf").value || "";
  save();
  closeModal();
}

function logoutParticipant() {
  state.profile = {};
  localStorage.setItem("tdi_state_v9", JSON.stringify(state));
  window.location.href = "index.html";
}

function renderModules() {
  const root = $("#moduleAccordion");
  if (!root || typeof MODULES === "undefined") return;

  root.innerHTML = MODULES.map(module => {
    const done = !!state.modules[module.id];
    const quiz = !!state.quizzes[module.id];
    const materials = (module.materiais || [])
      .map(item => `<a href="${item[1]}" target="_blank" rel="noopener">${item[0]}</a>`)
      .join("");

    return `
      <article class="accordionItem" id="modulo-${module.id}">
        <div class="accHeader" onclick="toggleModule(${module.id})">
          <div class="accNumber">${done ? "OK" : module.id}</div>
          <div>
            <small>${module.carga} · ${module.subtitulo}</small>
            <h3>${module.titulo}</h3>
          </div>
          <div class="accStatus">${done ? "Módulo concluído" : "Clique para abrir"} · ${quiz ? "Quiz aprovado" : "Quiz pendente"}</div>
        </div>
        <div class="accBody">
          <p>${module.descricao}</p>
          <div class="maguerez"><b>Arco de Maguerez:</b> observação da realidade, pontos-chave, teorização, hipóteses de solução e aplicação à realidade.</div>
          <h4>Materiais</h4>
          <div class="materials">${materials}</div>
          <div class="moduleActions">
            <button onclick="event.stopPropagation(); openModuleQuiz(${module.id})">Abrir quiz</button>
            <button class="ghost" onclick="event.stopPropagation(); completeModule(${module.id})">${done ? "Desmarcar conclusão" : "Concluir módulo"}</button>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

function toggleModule(id) {
  document.getElementById(`modulo-${id}`)?.classList.toggle("open");
}

function completeModule(id) {
  state.modules[id] = !state.modules[id];
  if (!state.modules[id]) delete state.modules[id];
  sendToSheets("modulo", { participante: state.profile, modulo: id, concluido: !!state.modules[id] });
  save();
}

function openModuleQuiz(id) {
  const module = MODULES.find(item => item.id === id);
  let html = `<h2>Quiz · Módulo ${id}</h2><p><b>${module.titulo}</b></p><form id="quizForm">`;

  module.quiz.forEach((question, index) => {
    html += `
      <div class="question">
        <b>${index + 1}. ${question.q}</b>
        ${question.opts.map((option, optionIndex) => `<label><input type="radio" name="q${index}" value="${optionIndex}"> ${option}</label>`).join("")}
        <div class="feedback" id="qfb${index}"></div>
      </div>
    `;
  });

  html += `<button type="button" onclick="checkModuleQuiz(${id})">Finalizar quiz</button><p id="quizMsg"></p></form>`;
  openModal(html);
}

function checkModuleQuiz(id) {
  const module = MODULES.find(item => item.id === id);
  let correct = 0;

  module.quiz.forEach((question, index) => {
    const selected = document.querySelector(`input[name=q${index}]:checked`);
    const feedback = $(`#qfb${index}`);
    if (selected && Number(selected.value) === question.a) {
      correct++;
      feedback.innerHTML = "Correto. " + question.fb;
    } else {
      feedback.innerHTML = "Revise este ponto. " + question.fb;
    }
  });

  if (correct >= Math.ceil(module.quiz.length * .67)) {
    state.quizzes[id] = true;
    $("#quizMsg").innerHTML = `Quiz aprovado (${correct}/${module.quiz.length}).`;
    sendToSheets("quiz", { participante: state.profile, modulo: id, acertos: correct, total: module.quiz.length });
    save();
  } else {
    $("#quizMsg").innerHTML = `Você acertou ${correct}/${module.quiz.length}. Revise o módulo e tente novamente.`;
  }
}

function renderMeetings() {
  const root = $("#meetings");
  if (!root) return;

  root.innerHTML = Array.from({ length: 8 }, (_, index) => index + 1).map(number => `
    <article class="meeting">
      <h3>Encontro ${number}</h3>
      <input id="meet${number}" placeholder="Palavra-chave">
      <button onclick="validateMeeting(${number})">Registrar presença</button>
      <p>${state.meetings[number] ? "Presença validada" : "Pendente"}</p>
    </article>
  `).join("");
}

function validateMeeting(number) {
  const value = ($(`#meet${number}`).value || "").trim().toLowerCase();
  if (value === TDI_CONFIG.senhaEncontros) {
    state.meetings[number] = true;
    sendToSheets("presenca", { participante: state.profile, encontro: number });
    save();
  } else {
    alert("Palavra-chave incorreta.");
  }
}

function openTest(type) {
  const questions = type === "pre" ? PRE_TEST : POST_TEST;
  const title = type === "pre" ? "Pré-teste" : "Pós-teste";
  let html = `
    <h2>${title}</h2>
    <table class="testTable">
      <tr><th></th><th>Pré-teste</th><th>Pós-teste</th></tr>
      <tr><td><b>Objetivo</b></td><td>Avaliar percepções iniciais</td><td>Avaliar aprendizagem após o curso</td></tr>
      <tr><td><b>Foco</b></td><td>Visão inicial do profissional</td><td>Conhecimento consolidado</td></tr>
      <tr><td><b>Questões</b></td><td>7</td><td>7</td></tr>
    </table>
    <form id="testForm">
  `;

  questions.forEach((question, index) => {
    html += `
      <div class="question">
        <b>Questão ${index + 1}</b>
        <p>${question.q}</p>
        ${question.opts.map((option, optionIndex) => `<label><input type="radio" name="t${index}" value="${optionIndex}"> ${option}</label>`).join("")}
        <div class="feedback" id="tfb${index}"></div>
      </div>
    `;
  });

  html += `<button type="button" onclick="finishTest('${type}')">Finalizar ${title}</button><p id="testMsg"></p></form>`;
  openModal(html);
}

function finishTest(type) {
  const questions = type === "pre" ? PRE_TEST : POST_TEST;
  let correct = 0;
  const answers = [];

  questions.forEach((question, index) => {
    const selected = document.querySelector(`input[name=t${index}]:checked`);
    const value = selected ? Number(selected.value) : null;
    answers.push(value);
    const feedback = $(`#tfb${index}`);
    if (value === question.a) {
      correct++;
      feedback.innerHTML = "Correto. " + question.fb;
    } else {
      feedback.innerHTML = "Ponto de atenção. " + question.fb;
    }
  });

  if (type === "pre") state.pre = true;
  else state.post = true;

  state.tests[type] = state.tests[type] || [];
  state.tests[type].push({ data: new Date().toLocaleString("pt-BR"), acertos: correct, total: questions.length, answers });
  sendToSheets(type === "pre" ? "pre_teste" : "pos_teste", { participante: state.profile, acertos: correct, total: questions.length, answers });
  save();
  $("#testMsg").innerHTML = `Resultado registrado: ${correct}/${questions.length}.`;
}

function openEvaluation() {
  openModal(`
    <h2>Avaliação do Curso</h2>
    <p>Esta avaliação é obrigatória para validar a certificação e produzir evidências do produto técnico.</p>
    <label>Conteúdo do curso
      <select id="evConteudo"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select>
    </label>
    <label>Plataforma
      <select id="evPlataforma"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select>
    </label>
    <label>Encontros síncronos
      <select id="evEncontros"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select>
    </label>
    <label>O que mais contribuiu para sua prática?<textarea id="evContribuicao" rows="4"></textarea></label>
    <label>Sugestões de melhoria<textarea id="evSugestoes" rows="4"></textarea></label>
    <button onclick="saveEvaluation()">Enviar avaliação</button>
  `);
}

function saveEvaluation() {
  const data = {
    conteudo: $("#evConteudo").value,
    plataforma: $("#evPlataforma").value,
    encontros: $("#evEncontros").value,
    contribuicao: $("#evContribuicao").value,
    sugestoes: $("#evSugestoes").value,
    data: new Date().toLocaleString("pt-BR")
  };

  state.evaluation = true;
  state.evals.push(data);
  sendToSheets("avaliacao", { participante: state.profile, ...data });
  save();
  closeModal();
  alert("Avaliação registrada. Obrigado!");
}

function calc() {
  const modules = Object.keys(state.modules).filter(key => state.modules[key]).length;
  const quizzes = Object.keys(state.quizzes).length;
  const meetings = Object.keys(state.meetings).length;
  const total = 8 + 8 + 8 + 1 + 1 + 1;
  const points = modules + quizzes + meetings + (state.pre ? 1 : 0) + (state.post ? 1 : 0) + (state.evaluation ? 1 : 0);
  return { modules, quizzes, meetings, pct: Math.round(points / total * 100), points, total };
}

function renderProgress() {
  const donut = $("#donut");
  if (!donut) return;

  const current = calc();
  donut.textContent = current.pct + "%";
  donut.style.background = `conic-gradient(var(--leaf) ${current.pct * 3.6}deg, #e6d6b3 0)`;

  const rows = [
    ["Módulos", current.modules, 8],
    ["Quizzes", current.quizzes, 8],
    ["Encontros", current.meetings, 8],
    ["Pré-teste", state.pre ? 1 : 0, 1],
    ["Pós-teste", state.post ? 1 : 0, 1],
    ["Avaliação", state.evaluation ? 1 : 0, 1]
  ];

  $("#bars").innerHTML = rows.map(row => `
    <div class="barRow">
      <span>${row[0]}</span>
      <div class="bar"><i style="width:${row[1] / row[2] * 100}%"></i></div>
      <b>${row[1]}/${row[2]}</b>
    </div>
  `).join("");

  $("#miniStats").innerHTML = [
    `${current.modules}/8 módulos`,
    `${current.quizzes}/8 quizzes`,
    `${current.meetings}/8 encontros`,
    state.evaluation ? "Avaliação feita" : "Avaliação pendente"
  ].map(item => `<span>${item}</span>`).join("");

  if ($("#topName")) $("#topName").textContent = state.profile.nome || "Participante";
  if ($("#avatar")) $("#avatar").textContent = (state.profile.nome || "P")[0].toUpperCase();
  if ($("#evalStatus")) $("#evalStatus").textContent = state.evaluation ? "Avaliação concluída" : "Avaliação pendente";
}

function openCronograma() {
  openModal(`
    <h2>Organização da formação</h2>
    <p>O cronograma será disponibilizado conforme a formação das turmas. Cada edição do curso poderá possuir datas específicas para os encontros síncronos e para a liberação dos módulos.</p>
    <p>Independentemente da turma, o percurso formativo seguirá a mesma estrutura pedagógica: pré-teste, oito módulos formativos, atividades individuais, quizzes, encontros síncronos, pós-teste, avaliação final e emissão do certificado.</p>
    <p>A carga horária de 22 horas será distribuída entre atividades assíncronas e encontros síncronos, respeitando o planejamento de cada turma.</p>
  `);
}

function bindSignupForms() {
  $$(".signup-form").forEach(form => {
    form.addEventListener("submit", event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      data.email = normalizeEmail(data.email);
      data.data = new Date().toLocaleString("pt-BR");
      state.profile = { ...state.profile, ...data };
      state.inscriptions.push(data);
      sendToSheets("inscricao", data);
      save();

      const message = form.parentElement.querySelector(".signupMsg");
      if (message) {
        message.textContent = "Inscrição registrada.";
      }
      document.querySelector(".next-after-signup")?.removeAttribute("hidden");
      form.reset();
    });
  });
}

function bindExistingSignupForms() {
  $$(".existing-signup-form").forEach(form => {
    const verifyExistingSignup = () => {
      const email = normalizeEmail(new FormData(form).get("email"));
      const inscription = [...state.inscriptions].reverse().find(item => normalizeEmail(item.email) === email);
      const message = form.parentElement.querySelector(".existingSignupMsg");

      if (!email) {
        if (message) message.textContent = "";
        return;
      }

      if (!inscription) {
        if (message) message.textContent = "Cadastro n\u00e3o encontrado neste navegador. Fa\u00e7a uma nova inscri\u00e7\u00e3o ou use o mesmo dispositivo em que se cadastrou.";
        return;
      }

      state.profile = { ...state.profile, ...inscription };
      localStorage.setItem("tdi_state_v9", JSON.stringify(state));
      if (message) message.textContent = "Cadastro encontrado. Voc\u00ea j\u00e1 pode acessar o curso.";
      document.querySelector(".next-after-signup")?.removeAttribute("hidden");
    };

    form.addEventListener("submit", event => {
      event.preventDefault();
      verifyExistingSignup();
    });

    form.querySelector("input[name=email]")?.addEventListener("input", event => {
      if (event.target.checkValidity()) verifyExistingSignup();
    });
  });
}

function requirementsOk() {
  const current = calc();
  return current.modules >= 8 && current.quizzes >= 8 && current.meetings >= 8 && state.pre && state.post && state.evaluation;
}

function generateCertificate() {
  const code = ($("#finalCode").value || "").trim().toLowerCase();
  if (!requirementsOk()) {
    $("#certResult").innerHTML = "<p>Certificado bloqueado: conclua módulos, quizzes, encontros, pré-teste, pós-teste e avaliação.</p>";
    return;
  }

  if (code !== TDI_CONFIG.codigoFinalCertificado) {
    $("#certResult").innerHTML = "<p>Código final incorreto.</p>";
    return;
  }

  const name = state.profile.nome || prompt("Digite o nome para o certificado:") || "Participante";
  const canvas = $("#certificateCanvas");
  const ctx = canvas.getContext("2d");
  const image = new Image();

  image.onload = function () {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(251,244,230,.72)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(255,250,240,.78)";
    ctx.fillRect(120, 120, 1360, 860);
    ctx.strokeStyle = "#c7922f";
    ctx.lineWidth = 12;
    ctx.strokeRect(80, 80, 1440, 940);
    ctx.strokeStyle = "#073c2d";
    ctx.lineWidth = 3;
    ctx.strokeRect(120, 120, 1360, 860);
    ctx.textAlign = "center";
    ctx.fillStyle = "#073c2d";
    ctx.font = "bold 82px Georgia";
    ctx.fillText("Certificado", 800, 270);
    ctx.font = "32px Arial";
    ctx.fillText("Certificamos que", 800, 355);
    ctx.font = "bold 64px Georgia";
    ctx.fillText(name, 800, 455);
    ctx.font = "32px Arial";
    ctx.fillText("concluiu o curso formativo", 800, 535);
    ctx.font = "bold 46px Georgia";
    ctx.fillText("Terreiro de Ideias: Pontes de Cuidado no SUS", 800, 610);
    ctx.font = "28px Arial";
    ctx.fillText("Carga horária: 22 horas", 800, 685);
    ctx.fillText("Emitido por: Terreiro de Ideias", 800, 735);
    const auth = "TDI-" + Date.now().toString(36).toUpperCase();
    ctx.fillStyle = "#8a6422";
    ctx.font = "24px Arial";
    ctx.fillText("Código de validação: " + auth, 800, 810);
    ctx.fillText(new Date().toLocaleDateString("pt-BR"), 800, 855);
    const url = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = "certificado-terreiro-de-ideias.png";
    link.click();
    $("#certResult").innerHTML = `<p>Certificado gerado e baixado como PNG.</p><img class="certPreview" src="${url}" alt="Prévia do certificado">`;
    sendToSheets("certificado", { participante: state.profile, codigo: auth, data: new Date().toLocaleString("pt-BR") });
  };

  image.src = "img/fundo-curso.png";
}

function openTeacher() {
  openModal(`
    <h2>Painel Professor / Mediador</h2>
    <p>Acesse com a senha do facilitador.</p>
    <input id="teacherPass" placeholder="Senha">
    <button onclick="teacherLogin()">Entrar</button>
    <div id="teacherArea"></div>
  `);
}

function teacherLogin() {
  const pass = ($("#teacherPass").value || "").trim().toLowerCase();
  if (pass !== TDI_CONFIG.senhaProfessor) {
    alert("Senha incorreta.");
    return;
  }

  const current = calc();
  $("#teacherArea").innerHTML = `
    <hr>
    <h2>Painel de Validação Científica</h2>
    <div class="teacherGrid">
      <article><b>Inscrições</b><p>${state.inscriptions.length}</p></article>
      <article><b>Progresso geral</b><p>${current.pct}%</p></article>
      <article><b>Certificação</b><p>${requirementsOk() ? "Apta" : "Pendente"}</p></article>
      <article><b>Pré-teste</b><p>${state.pre ? "Concluído" : "Pendente"}</p></article>
      <article><b>Pós-teste</b><p>${state.post ? "Concluído" : "Pendente"}</p></article>
      <article><b>Avaliação</b><p>${state.evaluation ? "Concluída" : "Pendente"}</p></article>
    </div>
    <h3>Ferramentas</h3>
    <button onclick="exportCSV('inscricoes')">Exportar inscrições CSV</button>
    <button onclick="exportCSV('progresso')">Exportar progresso CSV</button>
    <button onclick="openMaterialsHelp()">Como adicionar materiais</button>
    <button onclick="openSheetsHelp()">Configurar Google Sheets</button>
  `;
}

function teacherPageLogin() {
  const pass = ($("#teacherPagePass")?.value || "").trim().toLowerCase();
  if (pass !== TDI_CONFIG.senhaProfessor) {
    const msg = $("#teacherPageMsg");
    if (msg) msg.textContent = "Senha incorreta.";
    return;
  }

  $("#teacherLoginBox")?.setAttribute("hidden", "");
  $("#teacherPage")?.removeAttribute("hidden");
  renderTeacherPage();
}

function renderTeacherPage() {
  const statsRoot = $("#teacherPageStats");
  const chartRoot = $("#teacherPageChart");
  if (!statsRoot || !chartRoot) return;

  const current = calc();
  const preCount = state.tests?.pre?.length || (state.pre ? 1 : 0);
  const postCount = state.tests?.post?.length || (state.post ? 1 : 0);
  const evaluationCount = state.evals?.length || (state.evaluation ? 1 : 0);
  const certificateStatus = requirementsOk() ? "Apta" : "Pendente";

  const cards = [
    ["Inscrições", state.inscriptions.length],
    ["Progresso geral", current.pct + "%"],
    ["Módulos", `${current.modules}/8`],
    ["Quizzes", `${current.quizzes}/8`],
    ["Encontros", `${current.meetings}/8`],
    ["Certificação", certificateStatus],
    ["Pré-teste", preCount],
    ["Pós-teste", postCount],
    ["Avaliações", evaluationCount]
  ];

  statsRoot.innerHTML = cards.map(([label, value]) => `<article><b>${label}</b><p>${value}</p></article>`).join("");

  const chartRows = [
    ["Inscrições", state.inscriptions.length, Math.max(1, state.inscriptions.length)],
    ["Módulos", current.modules, 8],
    ["Quizzes", current.quizzes, 8],
    ["Encontros", current.meetings, 8],
    ["Pré-teste", state.pre ? 1 : 0, 1],
    ["Pós-teste", state.post ? 1 : 0, 1],
    ["Avaliação", state.evaluation ? 1 : 0, 1]
  ];

  chartRoot.innerHTML = chartRows.map(([label, value, total]) => `
    <div class="teacherChartRow">
      <span>${label}</span>
      <div><i style="width:${Math.min(100, value / total * 100)}%"></i></div>
      <b>${value}/${total}</b>
    </div>
  `).join("");
}

function exportCSV(type) {
  let csv = "";
  if (type === "inscricoes") {
    csv = "nome,cpf,email,telefone,cidade,profissao,instituicao,data\n" + state.inscriptions
      .map(row => ["nome", "cpf", "email", "telefone", "cidade", "profissao", "instituicao", "data"].map(key => `"${(row[key] || "").replaceAll('"', '""')}"`).join(","))
      .join("\n");
  } else {
    const current = calc();
    csv = `item,valor\nmodulos,${current.modules}/8\nquizzes,${current.quizzes}/8\nencontros,${current.meetings}/8\npre_teste,${state.pre}\npos_teste,${state.post}\navaliacao,${state.evaluation}\npercentual,${current.pct}%`;
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = `terreiro-${type}.csv`;
  link.click();
}

function exportTeacherCSV(type) {
  let csv = "";
  if (type === "testes") {
    const rows = [];
    (state.tests?.pre || []).forEach(item => rows.push(["pre_teste", item.data, item.acertos, item.total]));
    (state.tests?.post || []).forEach(item => rows.push(["pos_teste", item.data, item.acertos, item.total]));
    csv = "tipo,data,acertos,total\n" + rows.map(row => row.map(value => `"${String(value || "").replaceAll('"', '""')}"`).join(",")).join("\n");
  } else if (type === "avaliacoes") {
    csv = "data,conteudo,plataforma,encontros,contribuicao,sugestoes\n" + (state.evals || []).map(row =>
      ["data", "conteudo", "plataforma", "encontros", "contribuicao", "sugestoes"].map(key => `"${String(row[key] || "").replaceAll('"', '""')}"`).join(",")
    ).join("\n");
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = `terreiro-${type}.csv`;
  link.click();
}

function openMaterialsHelp() {
  openModal(`
    <h2>Como adicionar materiais</h2>
    <p>Os materiais do curso estão organizados nas pastas <b>modulos</b>, <b>atividades</b>, <b>teste</b> e <b>docs</b>.</p>
    <p>Para alterar ou acrescentar materiais, edite o arquivo <b>script/data.js</b> na lista <b>materiais</b> de cada módulo.</p>
    <p>Também existe o arquivo <b>MODELO-MATERIAIS-GOOGLE-SHEETS.csv</b> para organizar materiais por planilha.</p>
  `);
}

function openSheetsHelp() {
  openModal(`
    <h2>Configurar Google Sheets</h2>
    <ol>
      <li>Abra <b>script.google.com</b> e crie um projeto.</li>
      <li>Cole o conteúdo do arquivo <b>google-apps-script-inscricoes.js</b>.</li>
      <li>Publique como <b>Web App</b> com acesso para qualquer pessoa com o link.</li>
      <li>Copie a URL do Web App.</li>
      <li>Cole no arquivo <b>script/config.js</b>, em <b>googleAppsScriptURL</b>.</li>
    </ol>
    <p>Depois disso, inscrições, pré/pós-teste, presença, avaliação e certificado serão enviados para a planilha.</p>
  `);
}

function renderAll() {
  renderModules();
  renderMeetings();
  renderProgress();
}

document.addEventListener("DOMContentLoaded", () => {
  bindSignupForms();
  bindExistingSignupForms();
  renderAll();
});
