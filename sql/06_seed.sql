-- =====================================================================
-- Trazamed - 06_seed.sql : datos de prueba representativos
-- Las fechas son relativas a la fecha actual: hay citas de las dos semanas
-- anteriores (historial) y de la semana siguiente (agenda futura), así la
-- demo funciona sin importar el día en que se levante el proyecto.
-- =====================================================================

-- Función auxiliar temporal: fecha de (semana relativa, día ISO, hora).
-- semana 0 = esta semana, -1 = la anterior, 1 = la siguiente; dia 1 = lunes.
CREATE FUNCTION pg_temp.f(p_semana INT, p_dia INT, p_hora TIME)
RETURNS TIMESTAMP LANGUAGE sql AS $$
    SELECT (date_trunc('week', CURRENT_DATE)::DATE + p_semana * 7 + (p_dia - 1)) + p_hora;
$$;

-- ---------------------------------------------------------------------
-- Especialidades
-- ---------------------------------------------------------------------
INSERT INTO especialidad (nombre, descripcion, valor_consulta) VALUES
('Medicina General', 'Atención primaria y valoración inicial',            60000),
('Pediatría',        'Atención de niños y adolescentes',                   85000),
('Cardiología',      'Enfermedades del corazón y sistema circulatorio',   120000),
('Dermatología',     'Enfermedades de la piel, cabello y uñas',            95000),
('Ginecología',      'Salud femenina y control prenatal',                 100000),
('Ortopedia',        'Lesiones de huesos, músculos y articulaciones',     110000);

-- ---------------------------------------------------------------------
-- Médicos
-- ---------------------------------------------------------------------
INSERT INTO medico (documento, nombres, apellidos, registro_medico, email, telefono, id_especialidad) VALUES
('72145896', 'Ricardo Andrés',  'Mercado Peña',      'RM-08-1452', 'rmercado@sigec.co',  '3004561234', 1),
('32456781', 'Liliana Patricia','Orozco Vega',       'RM-08-2210', 'lorozco@sigec.co',   '3015678901', 1),
('80123456', 'Camilo Ernesto',  'Jaramillo Ríos',    'RM-08-3378', 'cjaramillo@sigec.co','3106789012', 2),
('52987654', 'Adriana Marcela', 'Villalba Cárdenas', 'RM-08-4125', 'avillalba@sigec.co', '3127890123', 3),
('79456123', 'Felipe Augusto',  'Rueda Lozano',      'RM-08-5093', 'frueda@sigec.co',    '3138901234', 4),
('1047852369','Natalia Sofía',  'Bermúdez Acosta',   'RM-08-6641', 'nbermudez@sigec.co', '3149012345', 5),
('72896541', 'Hernán Darío',    'Quintero Llanos',   'RM-08-7720', 'hquintero@sigec.co', '3160123456', 6),
('1143258963','Mónica Alejandra','Pineda Gutiérrez', 'RM-08-8814', 'mpineda@sigec.co',   '3171234567', 2);

-- ---------------------------------------------------------------------
-- Horarios: todos de lunes a viernes 08:00-12:00 y 14:00-18:00;
-- algunos también los sábados en la mañana.
-- ---------------------------------------------------------------------
INSERT INTO horario_medico (id_medico, dia_semana, hora_inicio, hora_fin)
SELECT m.id_medico, d.dia, t.ini, t.fin
FROM medico m
CROSS JOIN generate_series(1, 5) AS d(dia)
CROSS JOIN (VALUES (TIME '08:00', TIME '12:00'), (TIME '14:00', TIME '18:00')) AS t(ini, fin);

INSERT INTO horario_medico (id_medico, dia_semana, hora_inicio, hora_fin) VALUES
(1, 6, '08:00', '12:00'),
(3, 6, '08:00', '12:00'),
(8, 6, '08:00', '12:00');

-- ---------------------------------------------------------------------
-- Pacientes
-- ---------------------------------------------------------------------
INSERT INTO paciente (tipo_documento, documento, nombres, apellidos, fecha_nacimiento, sexo, telefono, email, direccion) VALUES
('CC', '1043567890', 'Andrés Felipe',    'Gómez Restrepo',   '1990-03-14', 'M', '3001112233', 'andres.gomez@mail.com',    'Cra 46 # 82-15, Barranquilla'),
('TI', '1129876543', 'Valentina',        'Pérez Ruiz',       '2014-07-22', 'F', '3002223344', NULL,                       'Cll 72 # 41-30, Barranquilla'),
('CC', '32765432',   'María Fernanda',   'Ospina Díaz',      '1985-11-02', 'F', '3003334455', 'mfospina@mail.com',        'Cra 53 # 98-12, Barranquilla'),
('CC', '72234567',   'Carlos Alberto',   'Mendoza Pacheco',  '1972-05-30', 'M', '3004445566', 'cmendoza@mail.com',        'Cll 84 # 51B-20, Barranquilla'),
('CC', '1001234567', 'Laura Camila',     'Rodríguez Silva',  '1998-09-17', 'F', '3005556677', 'laura.rodriguez@mail.com', 'Cra 38 # 74-09, Barranquilla'),
('CC', '8734561',    'José Luis',        'Barrios Charris',  '1960-01-25', 'M', '3006667788', NULL,                       'Cll 30 # 15-44, Soledad'),
('RC', '1130456789', 'Santiago',         'Herrera Molina',   '2020-12-05', 'M', '3007778899', NULL,                       'Cra 27 # 63-18, Barranquilla'),
('CC', '22456789',   'Ana Lucía',        'Vargas Ortega',    '1979-04-11', 'F', '3008889900', 'ana.vargas@mail.com',      'Cll 99 # 49-60, Barranquilla'),
('CE', '456789',     'Miguel Ángel',     'Torres Fuentes',   '1988-08-08', 'M', '3009990011', 'mtorres@mail.com',         'Cra 43 # 70-25, Barranquilla'),
('CC', '1045678123', 'Daniela',          'Castro Jiménez',   '1995-02-28', 'F', '3011112233', 'dcastro@mail.com',         'Cll 79 # 42F-11, Barranquilla'),
('CC', '72123456',   'Jorge Eliécer',    'Polo Martínez',    '1968-10-19', 'M', '3012223344', NULL,                       'Cra 8 # 45-90, Malambo'),
('TI', '1129345678', 'Sofía',            'Navarro Cantillo', '2012-06-03', 'F', '3013334455', NULL,                       'Cll 58 # 22-37, Barranquilla'),
('CC', '32123987',   'Patricia Elena',   'De la Hoz Ariza',  '1982-12-12', 'F', '3014445566', 'pdelahoz@mail.com',        'Cra 51 # 76-40, Barranquilla'),
('CC', '1140812345', 'Juan David',       'Suárez Rincón',    '2001-03-09', 'M', '3015556677', 'jdsuarez@mail.com',        'Cll 85 # 53-05, Barranquilla'),
('CC', '8765432',    'Luis Fernando',    'Escorcia Mejía',   '1955-07-07', 'M', '3016667788', NULL,                       'Cra 21 # 34-12, Barranquilla'),
('CC', '1048234567', 'Isabella',         'Montes Rojas',     '1999-11-21', 'F', '3017778899', 'imontes@mail.com',         'Cll 93 # 47-33, Barranquilla'),
('RC', '1131234567', 'Matías',           'Ramírez Guerrero', '2021-04-15', 'M', '3018889900', NULL,                       'Cra 35 # 54-21, Barranquilla'),
('CC', '22987654',   'Gloria Inés',      'Salcedo Bolaño',   '1970-09-30', 'F', '3019990011', 'gsalcedo@mail.com',        'Cll 68 # 38-14, Barranquilla'),
('CC', '1043987654', 'Sebastián',        'Ariza Cabrera',    '1993-05-05', 'M', '3021112233', 'sariza@mail.com',          'Cra 50 # 80-77, Barranquilla'),
('CC', '32543210',   'Carolina',         'Fontalvo Zapata',  '1987-01-18', 'F', '3022223344', 'cfontalvo@mail.com',       'Cll 76 # 59-02, Puerto Colombia');

-- ---------------------------------------------------------------------
-- Medicamentos (Betametasona queda con stock bajo para la demo)
-- ---------------------------------------------------------------------
INSERT INTO medicamento (nombre, presentacion, stock, stock_minimo, precio_unitario) VALUES
('Acetaminofén 500 mg',          'Tableta',            500, 50,   150),
('Ibuprofeno 400 mg',            'Tableta',            300, 40,   250),
('Amoxicilina 500 mg',           'Cápsula',            200, 30,   600),
('Loratadina 10 mg',             'Tableta',            150, 20,   300),
('Omeprazol 20 mg',              'Cápsula',            180, 30,   350),
('Losartán 50 mg',               'Tableta',            240, 40,   400),
('Metformina 850 mg',            'Tableta',            260, 40,   300),
('Salbutamol 100 mcg',           'Inhalador',           12, 10, 14000),
('Betametasona 0,05 %',          'Crema tubo 40 g',     10, 10,  9500),
('Sales de rehidratación oral',  'Sobre',               80, 20,  1200);

-- ---------------------------------------------------------------------
-- Citas. Se desactiva temporalmente el trigger de validación porque el
-- historial tiene fechas en el pasado (algo que la regla normal impide).
-- El trigger de auditoría sigue activo y registra la carga.
-- ---------------------------------------------------------------------
ALTER TABLE cita DISABLE TRIGGER trg_validar_cita;

INSERT INTO cita (id_paciente, id_medico, fecha_hora, motivo, estado) VALUES
-- hace dos semanas
( 1, 1, pg_temp.f(-2, 1, '08:00'), 'Control general anual',          'ATENDIDA'),   -- 1
( 2, 3, pg_temp.f(-2, 1, '09:00'), 'Fiebre y dolor de garganta',     'ATENDIDA'),   -- 2
( 4, 4, pg_temp.f(-2, 2, '10:00'), 'Dolor torácico ocasional',       'ATENDIDA'),   -- 3
( 3, 6, pg_temp.f(-2, 2, '14:00'), 'Control ginecológico',           'ATENDIDA'),   -- 4
( 5, 5, pg_temp.f(-2, 3, '08:30'), 'Acné',                           'ATENDIDA'),   -- 5
( 6, 4, pg_temp.f(-2, 3, '15:00'), 'Control de hipertensión',        'NO_ASISTIO'), -- 6
( 8, 1, pg_temp.f(-2, 4, '09:00'), 'Dolor de cabeza',                'CANCELADA'),  -- 7
(11, 7, pg_temp.f(-2, 4, '10:00'), 'Dolor de rodilla',               'ATENDIDA'),   -- 8
-- semana pasada
( 7, 8, pg_temp.f(-1, 1, '08:00'), 'Control de crecimiento',         'ATENDIDA'),   -- 9
( 9, 2, pg_temp.f(-1, 1, '10:30'), 'Gripa',                          'ATENDIDA'),   -- 10
(10, 5, pg_temp.f(-1, 2, '14:00'), 'Dermatitis',                     'ATENDIDA'),   -- 11
(13, 6, pg_temp.f(-1, 2, '15:00'), 'Control prenatal',               'NO_ASISTIO'), -- 12
(15, 4, pg_temp.f(-1, 3, '08:00'), 'Palpitaciones',                  'ATENDIDA'),   -- 13
(14, 7, pg_temp.f(-1, 3, '11:00'), 'Esguince de tobillo',            'ATENDIDA'),   -- 14
(12, 3, pg_temp.f(-1, 4, '09:30'), 'Tos persistente',                'ATENDIDA'),   -- 15
(18, 2, pg_temp.f(-1, 5, '16:00'), 'Control de diabetes',            'ATENDIDA'),   -- 16
-- semana siguiente (agenda futura)
(16, 1, pg_temp.f( 1, 1, '08:00'), 'Chequeo general',                'PROGRAMADA'), -- 17
(17, 3, pg_temp.f( 1, 1, '09:00'), 'Vacunación y control',           'PROGRAMADA'), -- 18
(19, 7, pg_temp.f( 1, 2, '10:00'), 'Dolor lumbar',                   'PROGRAMADA'), -- 19
(20, 6, pg_temp.f( 1, 2, '14:30'), 'Citología',                      'PROGRAMADA'), -- 20
( 6, 4, pg_temp.f( 1, 3, '08:00'), 'Control de hipertensión',        'PROGRAMADA'), -- 21
(13, 6, pg_temp.f( 1, 3, '15:00'), 'Control prenatal',               'PROGRAMADA'), -- 22
( 3, 5, pg_temp.f( 1, 4, '11:00'), 'Revisión de lunar',              'PROGRAMADA'), -- 23
( 1, 2, pg_temp.f( 1, 5, '09:00'), 'Resultados de laboratorio',      'PROGRAMADA'), -- 24
( 4, 4, pg_temp.f( 1, 5, '10:00'), 'Control de cardiología',         'PROGRAMADA'), -- 25
-- hoy (permiten atender o marcar inasistencia durante la demo)
( 2, 2, CURRENT_DATE + TIME '09:00', 'Control de rutina',            'PROGRAMADA'), -- 26
( 5, 7, CURRENT_DATE + TIME '10:00', 'Dolor de hombro',              'PROGRAMADA'), -- 27
(10, 3, CURRENT_DATE + TIME '11:00', 'Control pediátrico',           'PROGRAMADA'), -- 28
(14, 5, CURRENT_DATE + TIME '15:00', 'Revisión dermatológica',       'PROGRAMADA'); -- 29

ALTER TABLE cita ENABLE TRIGGER trg_validar_cita;

-- ---------------------------------------------------------------------
-- Consultas de las citas atendidas
-- ---------------------------------------------------------------------
INSERT INTO consulta (id_cita, diagnostico, observaciones, fecha_atencion)
SELECT c.id_cita, v.diagnostico, v.observaciones, c.fecha_hora + INTERVAL '25 minutes'
FROM (VALUES
    ( 1, 'Paciente sano',                          'Se solicitan exámenes de rutina'),
    ( 2, 'Faringoamigdalitis bacteriana',          'Reposo e hidratación'),
    ( 3, 'Dolor torácico atípico, ECG normal',     'Control en 3 meses'),
    ( 4, 'Examen ginecológico normal',             'Citología al día'),
    ( 5, 'Acné leve',                              'Higiene facial y control en 2 meses'),
    ( 8, 'Gonartrosis leve de rodilla derecha',    'Terapia física 10 sesiones'),
    ( 9, 'Crecimiento y desarrollo adecuados',     'Esquema de vacunación al día'),
    (10, 'Rinofaringitis viral',                   'Manejo sintomático'),
    (11, 'Dermatitis de contacto',                 'Evitar detergentes fuertes'),
    (13, 'Extrasístoles benignas',                 'Reducir consumo de café'),
    (14, 'Esguince grado I de tobillo izquierdo',  'Hielo y reposo relativo'),
    (15, 'Bronquitis aguda',                       'Control si persiste la tos'),
    (16, 'Diabetes tipo 2 controlada',             'Continuar dieta y ejercicio')
) AS v(id_cita, diagnostico, observaciones)
JOIN cita c ON c.id_cita = v.id_cita;

-- ---------------------------------------------------------------------
-- Fórmulas (el trigger trg_descontar_stock descuenta el inventario)
-- ---------------------------------------------------------------------
INSERT INTO formula_detalle (id_consulta, id_medicamento, cantidad, indicaciones)
SELECT co.id_consulta, v.id_medicamento, v.cantidad, v.indicaciones
FROM (VALUES
    ( 1, 1, 10, '1 tableta cada 8 horas si hay dolor'),
    ( 2, 1, 10, 'Media tableta cada 8 horas'),
    ( 2, 3, 21, '1 cápsula cada 8 horas por 7 días'),
    ( 3, 6, 30, '1 tableta diaria'),
    ( 8, 2, 20, '1 tableta cada 12 horas después de las comidas'),
    (10, 1, 10, '1 tableta cada 8 horas'),
    (10, 4,  5, '1 tableta diaria por 5 días'),
    (11, 9,  1, 'Aplicar capa delgada 2 veces al día'),
    (13, 6, 30, '1 tableta diaria'),
    (14, 2, 15, '1 tableta cada 8 horas por 5 días'),
    (15, 8,  1, '2 inhalaciones cada 6 horas'),
    (16, 7, 60, '1 tableta con el desayuno y la cena')
) AS v(id_cita, id_medicamento, cantidad, indicaciones)
JOIN consulta co ON co.id_cita = v.id_cita;

-- ---------------------------------------------------------------------
-- Pagos de las citas atendidas (valor de la especialidad + medicamentos recetados)
-- ---------------------------------------------------------------------
INSERT INTO pago (id_cita, valor, valor_medicamentos, metodo, fecha_pago)
SELECT c.id_cita, e.valor_consulta + med.total, med.total, v.metodo, c.fecha_hora + INTERVAL '30 minutes'
FROM (VALUES
    ( 1, 'EPS'), ( 2, 'EFECTIVO'), ( 3, 'TARJETA'), ( 4, 'EPS'),
    ( 5, 'TRANSFERENCIA'), ( 8, 'TARJETA'), ( 9, 'EPS'), (10, 'EFECTIVO'),
    (11, 'TARJETA'), (13, 'TRANSFERENCIA'), (14, 'EPS'), (15, 'EFECTIVO'), (16, 'EPS')
) AS v(id_cita, metodo)
JOIN cita c         ON c.id_cita = v.id_cita
JOIN medico m       ON m.id_medico = c.id_medico
JOIN especialidad e ON e.id_especialidad = m.id_especialidad
CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(fd.cantidad * md.precio_unitario), 0) AS total
    FROM consulta co
    JOIN formula_detalle fd ON fd.id_consulta = co.id_consulta
    JOIN medicamento md     ON md.id_medicamento = fd.id_medicamento
    WHERE co.id_cita = c.id_cita
) AS med;
