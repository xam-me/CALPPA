(() => {
// Malla de Ingeniería en Sistemas (187-4): [semestre, sigla, nombre, créditos, prerrequisitos]
const MALLA = `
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
`.trim().split('\n').map(l => { const [s, sigla, nombre, cr, pre] = l.split('|');
  const electiva = s === 'E' ? Math.ceil(+sigla.slice(3) / 2) : 0;
  return { sem: electiva ? 0 : +s, electiva, sigla, nombre, cr: +cr, pre: pre ? pre.split(',') : [] }; });
const POR_SIGLA = new Map(MALLA.map(m => [m.sigla, m]));
  Object.assign(window.CALPPA ||= {}, { MALLA, POR_SIGLA });
})();
