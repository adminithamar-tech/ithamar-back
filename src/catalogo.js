/* =====================================================================
   ITHAMAR · Catálogo, textos y datos del negocio
   Todo lo que el sitio muestra (servicios, precios, horarios, políticas)
   vive aquí. El panel de administración parte de estos datos y luego
   permite editarlos sin tocar código.
   ===================================================================== */
const CATALOGO = {
  negocio: {
    nombre: 'ITHAMAR',
    lugar: 'Casa Mora',
    direccion: 'Capellán Abarzúa 176',
    comuna: 'Providencia',
    ciudad: 'Santiago',
    mapa: 'https://www.google.com/maps/search/?api=1&query=Capell%C3%A1n+Abarz%C3%BAa+176%2C+Providencia%2C+Santiago',
    whatsapp: '56949064818',
    whatsappTexto: '+56 9 4906 4818',
    instagram: 'ithamar.cl',
    horarioTexto: [['Lunes a viernes', '09:00 – 21:00'], ['Sábado', '09:00 – 14:00'], ['Domingo', 'Cerrado']],
    recargoDomicilio: 5000,
    abonoPct: 10,
    descuentoBienvenida: 10,
  },

  categorias: [
    { id: 'masajes', nombre: 'Masajes', intro: 'Todos los masajes incluyen aromaterapia, y piedras calientes y ventosas a elección.', imagen: 'img/fotos/l45-2.webp' },
    { id: 'experiencias', nombre: 'Experiencias premium', intro: 'Sesiones largas que combinan varias técnicas para restaurar cuerpo y mente.', imagen: 'img/fotos/piedras-calientes.webp' },
    { id: 'drenaje', nombre: 'Drenaje linfático', intro: 'Drenaje linfático manual con presoterapia. Por sesión o en packs.', imagen: 'img/fotos/presoterapia.webp' },
    { id: 'reductivo', nombre: 'Reductivo y reafirmante', intro: 'Técnica manual con maderoterapia, electroestimulación, infrarrojo y ondas rusas.', imagen: 'img/fotos/l5-2.webp' },
    { id: 'holisticas', nombre: 'Terapias holísticas', intro: 'Terapias complementarias para equilibrar cuerpo, mente y energía.', imagen: 'img/fotos/reiki.webp' },
    { id: 'yoga', nombre: 'Yoga y movimiento', intro: 'Prácticas presenciales en Casa Mora, grupales o personalizadas.', imagen: 'img/fotos/img_6437.webp' },
    { id: 'productos', nombre: 'Productos', intro: 'Regalos de bienestar hechos con materiales naturales.', imagen: 'img/fotos/guatero-terapeutico.webp' },
  ],

  /* Necesidades: ayudan a elegir sin conocer el nombre técnico de cada terapia */
  necesidades: [
    { id: 'tension', titulo: 'Tengo tensión y dolor muscular', texto: 'Masaje descontracturante, mixto o deportivo.' },
    { id: 'relajar', titulo: 'Necesito relajarme', texto: 'Masaje de relajación, aromaterapia y experiencia restaurativa.' },
    { id: 'piernas', titulo: 'Siento mis piernas cansadas', texto: 'Drenaje linfático y recovery, según evaluación y condiciones de salud.' },
    { id: 'reducir', titulo: 'Quiero reducir y reafirmar', texto: 'Masaje reductivo con maderoterapia, electroestimulación, infrarrojo y ondas rusas.' },
    { id: 'recuperar', titulo: 'Quiero recuperarme y descansar', texto: 'Sauna Recovery, presoterapia y experiencias de recuperación.' },
    { id: 'embarazo', titulo: 'Estoy embarazada', texto: 'Masaje seguro en camilla especial, con cojines de soporte.' },
    { id: 'rutina', titulo: 'Quiero bienestar en mi rutina', texto: 'Yoga, terapias holísticas y autocuidado.' },
    { id: 'regalar', titulo: 'Quiero regalar', texto: 'Gift cards y productos de bienestar.', ir: '#regalar' },
    { id: 'equipo', titulo: 'Quiero bienestar para mi equipo', texto: 'Pausas saludables, talleres y programas para empresas.', ir: '#regalar' },
  ],

  complementos: { precio: 15000, minutos: 20, items: ['Limpieza energética Reiki', 'Reiki con enfoque en dolor', 'Reflexología', 'Biomagnetismo', 'Masaje Champi / craneal'] },

  servicios: [
    // ---------- MASAJES ----------
    { nombre: 'Masaje Descontracturante y/o Mixto · Cuerpo completo', categoria: 'masajes', duracion: '75 min', precio: 38000, imagen: 'img/fotos/450189de.webp', necesidades: ['tension', 'recuperar'],
      descripcion: 'Terapia profunda enfocada en aliviar tensiones musculares y contracturas.',
      incluye: 'Sauna Recovery, piedras calientes y aromaterapia',
      zonas: 'Pies y piernas hasta medio muslo (evitando zona genital y abdomen), caderas con glúteo medio, espalda completa, brazos, manos y cuello.' },
    { nombre: 'Masaje de Relajación · Cuerpo completo', categoria: 'masajes', duracion: '60 min', precio: 30000, imagen: 'img/fotos/l47-2.webp', necesidades: ['relajar', 'recuperar'],
      descripcion: 'Maniobras suaves que inducen calma, reducen el estrés y armonizan cuerpo y mente. El calor de las piedras y el sauna intensifican el bienestar.',
      incluye: 'Sauna Recovery, piedras calientes y aromaterapia',
      zonas: 'Pies y piernas hasta medio muslo (evitando zona genital y abdomen), caderas con glúteo medio, espalda completa, brazos, manos y cuello.' },
    { nombre: 'Masaje Descontracturante y/o Mixto · Énfasis relajar', categoria: 'masajes', duracion: '60 min', precio: 28500, imagen: 'img/fotos/0926324d.webp', necesidades: ['tension'],
      descripcion: 'Cuello, espalda, brazos y manos.', incluye: 'Piedras calientes y aromaterapia' },
    { nombre: 'Masaje de Relajación', categoria: 'masajes', duracion: '45 min', precio: 25000, imagen: 'img/fotos/img_7646.webp', necesidades: ['relajar'],
      descripcion: 'Maniobras suaves que inducen calma y bienestar integral. Cuello, espalda, brazos y manos.', incluye: 'Piedras calientes y aromaterapia' },
    { nombre: 'Masaje Champi · Relajación craneal', categoria: 'masajes', duracion: '45 min', precio: 25000, imagen: 'img/fotos/img_6517.webp', necesidades: ['relajar'],
      descripcion: 'Masaje suave que reduce el estrés y armoniza cuerpo y mente.' },
    { nombre: 'Masaje Maxilofacial, Craneal y Bruxismo', categoria: 'masajes', duracion: '60 min', precio: 28500, imagen: 'img/fotos/img_7657.webp', necesidades: ['tension'],
      descripcion: 'Terapia profunda para aliviar tensiones musculares. Incluye cuello y hombros.', incluye: 'Piedras calientes y aromaterapia' },
    { nombre: 'Maxilofacial, Craneal y Bruxismo + Espalda completa', categoria: 'masajes', duracion: '75 min', precio: 38000, imagen: 'img/fotos/img_7657.webp', necesidades: ['tension'],
      descripcion: 'Terapia profunda enfocada en liberar tensiones musculares. Incluye espalda completa, manos y cuello.', incluye: 'Piedras calientes y aromaterapia' },
    { nombre: 'Masaje Deportivo · Piernas', categoria: 'masajes', duracion: '60 min', precio: 30000, imagen: 'img/fotos/deportivo-piernas.webp', necesidades: ['tension', 'piernas', 'recuperar'],
      descripcion: 'Descontracturante en caderas, glúteo, piernas completas y pies, más presoterapia (activación de drenaje linfático). Favorece la flexibilidad, previene lesiones y acelera la recuperación post ejercicio.',
      incluye: 'Presoterapia, piedras calientes y aromaterapia' },
    { nombre: 'Masaje Embarazada', categoria: 'masajes', duracion: '75 min', precio: 40000, imagen: 'img/fotos/embarazada1.webp', necesidades: ['embarazo', 'piernas'],
      descripcion: 'Técnica mixta segura: relajación en espalda, brazos, manos y cuello, más drenaje linfático en piernas y pies. Se realiza en camilla especial para embarazadas, con cojines de soporte.',
      incluye: 'Piedras calientes y aromaterapia' },

    // ---------- EXPERIENCIAS ----------
    { nombre: 'Masaje Restaurativo Integral', categoria: 'experiencias', duracion: '90 min', precio: 50000, imagen: 'img/fotos/piedras-calientes.webp', destacado: 'Experiencia premium', necesidades: ['relajar', 'recuperar', 'tension'],
      descripcion: 'Sauna Recovery, reflexología en pies, espalda completa, manos y cuello (mixto), piernas mixto con activación de drenaje linfático, masaje craneal, maxilofacial y opción bruxismo con técnica champi. Restaura, reduce el estrés y armoniza cuerpo y mente.',
      incluye: 'Sauna Recovery, piedras calientes y aromaterapia' },
    { nombre: 'Experiencia Personalizada Ithamar', categoria: 'experiencias', duracion: '120 min', precio: 79990, imagen: 'img/fotos/img_6506.webp', destacado: 'Firma de la casa', necesidades: ['relajar', 'recuperar'],
      descripcion: 'Evaluación inicial, masoterapia personalizada y combinación de terapias según tus necesidades: aromaterapia, ventosas, reflexología, piedras calientes, Reiki y otras técnicas. Un espacio dedicado a tu proceso de recuperación y autocuidado.' },

    // ---------- DRENAJE LINFÁTICO ----------
    { nombre: 'Drenaje Linfático Manual con Presoterapia', categoria: 'drenaje', imagen: 'img/fotos/presoterapia.webp', necesidades: ['piernas', 'recuperar'],
      descripcion: 'Técnica suave que estimula el sistema linfático y favorece la eliminación de líquidos y toxinas. Ayuda a disminuir la inflamación, mejorar la circulación y acelerar la recuperación.',
      idealPara: 'Piernas pesadas o cansadas, hinchazón y retención de líquidos, edema leve, sedentarismo o largas horas de pie, lipedema y linfedema (según evaluación), recuperación postoperatoria (con autorización médica).',
      zonas: 'Abdomen (cintura y cadera), brazos o piernas. Ambos brazos o ambas piernas cuentan como 1 zona.',
      opciones: [
        { nombre: '1 zona', duracion: '60 min', precio: 35000, pack3: 99000, pack6: 192000 },
        { nombre: '2 zonas', duracion: '75 min', precio: 42000, pack3: 119000, pack6: 228000 },
        { nombre: 'Cuerpo completo', duracion: '90 min', precio: 57000, pack3: 162000, pack6: 312000 },
      ],
      nota: 'El tiempo y las zonas pueden variar según el tipo de retención, ganglios de activación o condición postoperatoria, de acuerdo con indicación médica cuando corresponda. Los packs se usan dentro del período establecido.' },

    // ---------- REDUCTIVO ----------
    { nombre: 'Drenaje Reductivo y Reafirmante', categoria: 'reductivo', imagen: 'img/fotos/img_4391.webp', necesidades: ['reducir'],
      descripcion: 'Técnica manual con maderoterapia, electroestimulación, infrarrojo y ondas rusas, para favorecer el drenaje, mejorar la apariencia de la piel y complementar objetivos de modelación y reafirmación.',
      zonas: 'Abdomen (cintura y cadera), espalda (pliegue del sostén), brazos, piernas (muslos).',
      opciones: [
        { nombre: '1 zona', duracion: '60 min', precio: 30000, pack3: 87000, pack6: 165000 },
        { nombre: '2 zonas', duracion: '75 min', precio: 37000, pack3: 108000, pack6: 204000 },
        { nombre: '3 zonas', duracion: '90 min', precio: 42000, pack3: 123000, pack6: 234000 },
        { nombre: '4 zonas', duracion: '120 min', precio: 48000, pack3: 141000, pack6: 276000 },
        { nombre: 'Levantamiento de glúteos + drenaje de celulitis', duracion: '60 min', precio: 30000, pack3: 87000, pack6: 165000 },
      ],
      nota: 'Contraindicaciones y precauciones: embarazo, trombosis o flebitis, várices importantes, alteraciones de coagulación, uso de anticoagulantes, lesiones o infecciones cutáneas, inflamación aguda, enfermedades cardiovasculares descompensadas y dolor de origen desconocido. Puede producir hematomas, enrojecimiento, sensibilidad o molestias temporales. Se recomienda evaluación previa.' },

    // ---------- HOLÍSTICAS ----------
    { nombre: 'Reiki', categoria: 'holisticas', duracion: '60 min', precio: 28000, imagen: 'img/fotos/reiki.webp', necesidades: ['relajar', 'rutina'],
      descripcion: 'Limpieza energética o enfoque al dolor. Canalización de energía universal que armoniza el cuerpo físico, mental y emocional, y favorece la liberación de bloqueos.', incluye: 'Aromaterapia' },
    { nombre: 'Terapia Floral', categoria: 'holisticas', duracion: '60 min', precio: 28000, imagen: 'img/fotos/lu12-2.webp', necesidades: ['rutina', 'relajar'],
      descripcion: 'Esencias florales naturales aplicadas de forma personalizada para equilibrar las emociones, reducir el estrés, manejar la ansiedad y acompañar procesos emocionales.', incluye: 'Aromaterapia' },
    { nombre: 'Reflexología', categoria: 'holisticas', duracion: '60 min', precio: 28000, imagen: 'img/fotos/l18-2.webp', necesidades: ['piernas', 'relajar'],
      descripcion: 'Estimulación de puntos reflejos en pies y manos, que promueve el equilibrio energético, la circulación y una relajación profunda.', incluye: 'Aromaterapia' },
    { nombre: 'Biomagnetismo', categoria: 'holisticas', duracion: '60 min', precio: 28000, imagen: 'img/fotos/img_6533.webp', necesidades: ['rutina', 'recuperar'],
      descripcion: 'Imanes terapéuticos que favorecen el equilibrio del pH corporal, mejoran la oxigenación y apoyan los procesos naturales de recuperación física.', incluye: 'Aromaterapia' },
    { nombre: 'Auriculoterapia', categoria: 'holisticas', precio: 15000, imagen: 'img/fotos/auriculoterapia.webp', necesidades: ['rutina', 'tension'],
      descripcion: 'Estimulación de puntos del pabellón auricular con microagujas de acupuntura estériles. Favorece el equilibrio energético, el alivio del dolor y la regulación emocional.' },

    // ---------- YOGA ----------
    { nombre: 'Aero Yoga', categoria: 'yoga', imagen: 'img/fotos/img_6437.webp', soloCasaMora: true, necesidades: ['rutina'],
      descripcion: 'Posturas de yoga con una tela suspendida para explorar el movimiento, la fuerza, la flexibilidad, el equilibrio y la conciencia corporal. Combina suspensión, posturas adaptadas, respiración consciente y relajación.',
      idealPara: 'Fuerza y estabilidad · flexibilidad y movilidad · equilibrio y coordinación · conciencia corporal · desconexión y bienestar.',
      opciones: [
        { nombre: 'Clase de prueba', precio: 7000 },
        { nombre: 'Clase individual', precio: 10000 },
        { nombre: 'Mensualidad', precio: 35000 },
      ],
      nota: 'Presencial en Casa Mora, Capellán Abarzúa 176, Providencia.' },
    { nombre: 'Yogaterapia · Grupal o personalizada', categoria: 'yoga', duracion: '60 min', precio: 20000, desde: true, imagen: 'img/fotos/img_7659.webp', necesidades: ['rutina', 'relajar'],
      descripcion: 'Posturas suaves, respiración consciente y meditación, adaptadas a cada persona o grupo. Contribuye al bienestar físico, la estabilidad emocional y la conexión mente-cuerpo.',
      incluye: 'Aromaterapia y sonoterapia con cuencos', nota: 'Valor por clase según cantidad de participantes.' },

    // ---------- PRODUCTOS ----------
    { nombre: 'Guatero de Semillas Aromático', categoria: 'productos', tipo: 'producto', precio: 9990, imagen: 'img/fotos/guatero-terapeutico.webp', necesidades: ['regalar', 'tension'],
      descripcion: 'Elaborado con materiales naturales. Alivia dolores musculares y contracturas con calor terapéutico y confort.',
      opciones: [{ nombre: 'Genérico', precio: 9990 }, { nombre: 'Útero', precio: 9990 }, { nombre: 'Antifaz', precio: 9990 }] },
    { nombre: 'Aromaterapia · Sinergia Bienestar', categoria: 'productos', tipo: 'producto', precio: 8990, imagen: 'img/fotos/aromaterapia1.webp', necesidades: ['regalar', 'relajar'],
      descripcion: 'Aceites esenciales y sinergias naturales que estimulan los sentidos, equilibran las emociones y crean ambientes de serenidad.',
      opciones: [{ nombre: 'Lavanda', precio: 8990 }, { nombre: 'Menta', precio: 8990 }, { nombre: 'Bergamota', precio: 8990 }] },
  ],

  politicas: [
    ['Reservas y puntualidad', 'Toda atención requiere reserva previa y está sujeta a disponibilidad. La reserva se confirma una vez coordinada y realizado el abono correspondiente, cuando este sea solicitado. Se solicita puntualidad: los atrasos podrán afectar el tiempo de atención para respetar las reservas posteriores.'],
    ['Cancelaciones y reagendamientos', 'Las cancelaciones o reagendamientos deben realizarse con al menos 24 horas de anticipación. Las cancelaciones fuera de este plazo o la inasistencia implican la pérdida del abono realizado, según las condiciones informadas al reservar.'],
    ['Evaluación y personalización', 'Las sesiones pueden incluir una evaluación inicial y adaptarse según las necesidades, objetivos y condiciones de cada persona.'],
    ['Información de salud y seguridad', 'Infórmanos antes cualquier condición de salud, lesión, embarazo, alergia, medicamento, tratamiento o contraindicación. Las terapias están sujetas a evaluación y podrán modificarse, suspenderse o postergarse si existen contraindicaciones. Los servicios no reemplazan la evaluación, diagnóstico ni tratamiento médico cuando corresponda.'],
    ['Atención a domicilio', 'Sujeta a disponibilidad, cobertura y costo de traslado informado previamente (desde $5.000 adicionales según sector). Se debe facilitar un estacionamiento disponible y seguro para la profesional, y el lugar debe contar con condiciones adecuadas de higiene, privacidad y seguridad. Los horarios pueden verse afectados por tráfico u otros imprevistos, que se informarán oportunamente.'],
    ['Gift Cards', 'Vigencia de 2 meses desde la fecha de compra; requieren reserva previa y están sujetas a disponibilidad. Pueden reactivarse dentro de los 2 meses posteriores al vencimiento pagando $15.000; pasado ese período no pueden usarse ni reactivarse. Son transferibles previa coordinación y no son canjeables por dinero.'],
    ['Promociones y descuentos', 'Las promociones, descuentos, packs y Gift Cards no son acumulables, salvo que se indique expresamente lo contrario.'],
    ['Recomendaciones posteriores', 'Según la atención realizada, podemos entregarte recomendaciones de autocuidado, hidratación, descanso y cuidados posteriores.'],
    ['Modificaciones de servicios', 'Ithamar.cl podrá modificar sus servicios, protocolos y disponibilidad, respetando las reservas y compras ya realizadas. Al reservar, comprar o usar un servicio o Gift Card, declaras conocer estas políticas.'],
  ],
};
export default CATALOGO;
