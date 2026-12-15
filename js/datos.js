(() => {
// Mallas por carrera: [semestre, sigla, nombre, créditos, prerrequisitos]
// semestre: E = electiva · T = titulación intermedia (no hace falta para la licenciatura)
const leer = texto => texto.trim().split('\n').map(l => { const [s, sigla, nombre, cr, pre] = l.split('|');
  const electiva = s === 'E' ? Math.ceil((+sigla.slice(3) % 100) / 2) : 0; // 001-002 y 201-202 = nivel 1
  return { sem: electiva ? 0 : s === 'T' ? 6 : +s, opcional: s === 'T', electiva, sigla, nombre, cr: +cr, pre: pre ? pre.split(',') : [] }; });
const carrera = (codigo, nombre, corto, texto, alias = {}) => {
  const malla = leer(texto);
  return { codigo, nombre, corto, malla, alias, porSigla: new Map(malla.map(m => [m.sigla, m])) };
};

const CARRERAS = {
'187-4': carrera('187-4', 'Ingeniería en Sistemas', 'Sistemas', `
1|FIS100|Física I|6|
1|INF110|Introducción a la Informática|5|
1|INF119|Estructuras Discretas|5|
1|LIN100|Inglés Técnico I|4|
1|MAT101|Cálculo I|5|
2|FIS102|Física II|6|FIS100
2|INF120|Programación I|5|INF110
2|LIN101|Inglés Técnico II|4|LIN100
2|MAT102|Cálculo II|5|MAT101
2|MAT103|Álgebra Lineal|5|INF119
3|ADM100|Administración|4|
3|INF210|Programación II|5|MAT103,INF120
3|INF211|Arquitectura de Computadoras|5|INF120,FIS102
3|MAT207|Ecuaciones Diferenciales|5|MAT102
3|FIS200|Física III|6|FIS102
4|ADM200|Contabilidad|4|ADM100
4|INF220|Estructura de Datos I|5|MAT101,INF210
4|INF221|Programación Ensamblador|5|INF211
4|MAT202|Probabilidades y Estadística I|5|MAT102
4|MAT205|Métodos Numéricos|5|MAT207
5|ADM330|Organización y Métodos|5|ADM200
5|ECO300|Economía para la Gestión|5|ADM200
5|INF310|Estructura de Datos II|5|INF220
5|INF312|Base de Datos I|5|INF220
5|MAT302|Probabilidades y Estadística II|5|MAT202
6|ADM320|Finanzas para la Empresa|5|ADM330
6|INF322|Base de Datos II|5|INF312
6|INF323|Sistemas Operativos I|5|INF310
6|INF342|Sistemas de Información I|5|INF312
6|MAT329|Investigación Operativa I|5|MAT302
7|INF413|Sistemas Operativos II|5|INF323
7|INF432|Sistemas para el Soporte a la Toma de Decisiones|5|INF342,INF322
7|MAT419|Investigación Operativa II|5|MAT329
7|INF433|Redes I|5|INF323
7|INF412|Sistemas de Información II|5|INF342,INF322
8|ECO449|Preparación y Evaluación de Proyectos|5|MAT419
8|INF422|Ingeniería de Software I|5|INF412
8|INF423|Redes II|5|INF433
8|INF442|Sistemas de Información Geográfica|4|INF412
8|INF462|Auditoría Informática|4|ADM320,INF412
9|INF511|Taller de Grado I|5|
9|INF512|Ingeniería de Software II|5|INF423,INF422,INF442
9|INF513|Tecnología Web|5|ECO449,INF462
9|INF552|Arquitectura del Software|4|
10|GRL001|Modalidad de Graduación|5|INF511,INF512,INF513,INF552
E|ELC001|Administración de Recursos Humanos|3|
E|ELC002|Costos y Presupuestos|3|
E|ELC003|Producción y Marketing|3|
E|ELC004|Reingeniería|3|
E|ELC005|Ingeniería de la Calidad|3|
E|ELC006|Benchmarking|3|
E|ELC007|Introducción a la Macroeconomía|3|
E|ELC008|Legislación en Ciencias de la Computación|3|
`),
// alias: en el dibujo de la malla de Redes, Tecnología Web figura como RDS513 y en el plan como INF513
'187-5': carrera('187-5', 'Ingeniería en Redes y Telecomunicaciones', 'Redes y Telecomunicaciones', `
1|FIS100|Física I|6|
1|INF110|Introducción a la Informática|5|
1|INF119|Estructuras Discretas|5|
1|LIN100|Inglés Técnico I|4|
1|MAT101|Cálculo I|5|
2|FIS102|Física II|6|FIS100
2|INF120|Programación I|5|INF110
2|LIN101|Inglés Técnico II|4|LIN100
2|MAT102|Cálculo II|5|MAT101
2|MAT103|Álgebra Lineal|5|INF119
3|INF211|Arquitectura de Computadoras|5|INF120,FIS102
3|INF210|Programación II|5|INF120,MAT103
3|MAT207|Ecuaciones Diferenciales|5|MAT102
3|RDS210|Análisis de Circuitos|5|FIS102
3|ELT241|Teoría de Campos|5|FIS102
4|MAT202|Probabilidades y Estadística I|5|MAT102
4|INF221|Programación Ensamblador|5|INF211
4|MAT205|Métodos Numéricos|5|MAT207
4|INF220|Estructura de Datos I|5|INF210,MAT101
4|RDS220|Análisis de Circuitos Electrónicos|4|RDS210
5|MAT302|Probabilidades y Estadística II|4|MAT202
5|INF312|Base de Datos I|5|INF220
5|RDS310|Electrónica Aplicada a Redes|5|RDS220
5|ELT352|Sistemas Lógicos y Digitales I|5|RDS220
5|ELT354|Señales y Sistemas|5|ELT241,MAT207
6|INF323|Sistemas Operativos I|5|RDS310
6|INF322|Base de Datos II|5|INF312
6|MAT329|Investigación Operativa I|5|MAT302
6|ELT362|Sistemas Lógicos y Digitales II|5|ELT352
6|RDS320|Interpretación de Sistemas y Señales|5|ELT354,MAT205
T|GRT001|Modalidad de Titulación Técnico Superior|5|
7|INF433|Redes I|5|INF323,ELT354
7|INF413|Sistemas Operativos II|5|INF323
7|MAT419|Investigación Operativa II|5|MAT329
7|RDS410|Aplicaciones con Microprocesadores|5|ELT362,INF221
7|ELT374|Sistemas de Comunicación I|5|RDS320,ELT354
8|INF423|Redes II|5|INF433
8|ECO449|Preparación y Evaluación de Proyectos|5|MAT419
8|RDS421|Taller de Análisis y Diseño de Redes|5|INF433
8|RDS429|Legislación en Redes y Comunicaciones|5|INF433,ELT374
8|ELT384|Sistemas de Comunicación II|5|ELT374
9|INF511|Taller de Grado I|5|ECO449,RDS421,INF423,RDS429,ELT384
9|INF513|Tecnología Web|5|ECO449,RDS421,INF423,RDS429,ELT384
9|RDS511|Gestión y Administración de Redes|5|ECO449,RDS421,INF423,RDS429,ELT384
9|RDS512|Redes Inalámbricas y Comunicaciones Móviles|5|ECO449,RDS421,INF423,RDS429,ELT384
9|RDS519|Seguridad en Redes y Transmisión de Datos|5|ECO449,RDS421,INF423,RDS429,ELT384
10|GRL001|Modalidad de Graduación|5|INF511,INF513,RDS511,RDS512,RDS519
E|ELC201|Diseño de Circuitos Integrados|3|
E|ELC202|Instrumentación|3|
E|ELC203|Sistemas de Comunicación SCADA|3|
E|ELC204|Televisión Digital|3|
E|ELC205|Domótica|3|
E|ELC206|Líneas de Transmisión y Antenas|3|
E|ELC207|Técnicas de Presentación para Ingeniería|3|
E|ELC208|Redes Adhoc|3|
`, { RDS513: 'INF513' }),
};
  Object.assign(window.CALPPA ||= {}, { CARRERAS });
})();
