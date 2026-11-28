/**
 * Standard SAE J2012 / ISO 15031-6 Generic Diagnostic Trouble Code (DTC) Dictionary.
 * Fully bundled open-standard OBD-II fault code database with zero external vendor API dependencies.
 */

export interface DtcCodeEntry {
  code: string
  system: 'Powertrain' | 'Chassis' | 'Body' | 'Network'
  subsystem: string
  title: string
  description: string
  symptoms: string[]
  causes: string[]
  severity: 'low' | 'medium' | 'high' | 'critical'
}

export const COMMON_DTC_CODES: DtcCodeEntry[] = [
  {
    code: 'P0100',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'Mass or Volume Air Flow Circuit Malfunction',
    description:
      'The Engine Control Module (ECM) detects an unexpected signal frequency or voltage from the Mass Air Flow (MAF) sensor.',
    symptoms: [
      'Check Engine Light illuminated',
      'Engine hesitation or stalling',
      'Rough idling',
      'Decreased fuel economy',
      'Black exhaust smoke',
    ],
    causes: [
      'Faulty or dirty MAF sensor',
      'Air intake duct leak / vacuum leak',
      'Damaged wiring or loose connector',
      'Clogged air filter',
    ],
    severity: 'medium',
  },
  {
    code: 'P0101',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'Mass or Volume Air Flow Circuit Range/Performance Problem',
    description:
      'The MAF sensor output does not agree with calculated airflow based on throttle position, RPM, and manifold absolute pressure.',
    symptoms: [
      'Loss of engine power',
      'Rough engine run',
      'Check Engine Light on',
      'Hard starting',
    ],
    causes: [
      'Contaminated hot wire on MAF sensor',
      'Cracked intake tube between MAF and throttle body',
      'Dirty air filter',
      'Exhaust restriction (clogged catalytic converter)',
    ],
    severity: 'medium',
  },
  {
    code: 'P0102',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'Mass or Volume Air Flow Circuit Low Input',
    description:
      'The signal voltage from the MAF sensor dropped below the lower operational threshold (typically < 0.2V).',
    symptoms: ['Rough idle', 'Engine stalling', 'Check engine light on', 'Poor acceleration'],
    causes: [
      'Short to ground in signal circuit',
      'Broken signal wire',
      'Faulty sensor ground',
      'Failed MAF sensor',
    ],
    severity: 'medium',
  },
  {
    code: 'P0113',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'Intake Air Temperature Sensor 1 Circuit High Input',
    description:
      'The IAT sensor circuit voltage is higher than calibrated (indicating open circuit or extremely cold air reading).',
    symptoms: ['Check Engine Light', 'Poor fuel economy', 'Rich fuel mixture symptoms'],
    causes: [
      'Disconnected IAT sensor plug',
      'Open circuit in IAT signal or ground line',
      'Internal failure of IAT sensor',
    ],
    severity: 'low',
  },
  {
    code: 'P0115',
    system: 'Powertrain',
    subsystem: 'Engine Coolant Temperature',
    title: 'Engine Coolant Temperature Circuit Malfunction',
    description:
      'The ECM detects an abnormal voltage or erratic reading from the Engine Coolant Temperature (ECT) sensor.',
    symptoms: [
      'Temperature gauge not working or reading erratic',
      'Cooling fans running constantly',
      'Hard starting when warm',
      'Poor fuel economy',
    ],
    causes: [
      'Defective ECT sensor',
      'Corroded sensor pins/connector',
      'Low coolant level / air in cooling system',
      'Faulty thermostat',
    ],
    severity: 'medium',
  },
  {
    code: 'P0128',
    system: 'Powertrain',
    subsystem: 'Engine Cooling System',
    title: 'Coolant Thermostat (Coolant Temperature Below Thermostat Regulating Temperature)',
    description:
      'The engine coolant has not reached operating temperature within a specified run time or drive cycle.',
    symptoms: [
      'Heater blows lukewarm air',
      'Check Engine Light',
      'Slightly higher fuel consumption',
      'Temperature gauge stays low',
    ],
    causes: [
      'Thermostat stuck open or opening prematurely',
      'Faulty ECT sensor',
      'Low coolant level',
      'Radiator fan running continuously',
    ],
    severity: 'low',
  },
  {
    code: 'P0130',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering / O2 Sensor',
    title: 'O2 Sensor Circuit Malfunction (Bank 1, Sensor 1)',
    description:
      'The upstream oxygen sensor in Bank 1 is not outputting a reliable voltage signal within the expected switching range.',
    symptoms: [
      'Check Engine Light',
      'Failed emissions test',
      'Increased fuel consumption',
      'Subtle engine surging',
    ],
    causes: [
      'Exhaust leak upstream of O2 sensor',
      'Damaged wiring or melted harness',
      'O2 sensor element contamination',
      'Internal sensor heater failure',
    ],
    severity: 'medium',
  },
  {
    code: 'P0135',
    system: 'Powertrain',
    subsystem: 'O2 Sensor Heater Circuit',
    title: 'O2 Sensor Heater Circuit Malfunction (Bank 1, Sensor 1)',
    description:
      'The internal heater element of the upstream O2 sensor failed to draw expected current or circuit is open.',
    symptoms: [
      'Check Engine Light',
      'Delayed closed-loop operation',
      'Higher cold-start emissions',
    ],
    causes: [
      'Blown O2 heater fuse',
      'Open circuit in heater element inside O2 sensor',
      'Harness fault or ground fault',
    ],
    severity: 'low',
  },
  {
    code: 'P0171',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'System Too Lean (Bank 1)',
    description:
      'The ECM has added maximum positive fuel trim (typically > 20-25%) to compensate for an unmetered air leak or insufficient fuel delivery in Bank 1.',
    symptoms: [
      'Check Engine Light illuminated',
      'Rough idling or lean misfires',
      'Hesitation upon acceleration',
      'Decreased fuel efficiency',
    ],
    causes: [
      'Intake manifold vacuum leak or PCV hose leak',
      'Dirty/faulty MAF sensor',
      'Low fuel pressure or clogged fuel filter',
      'Clogged fuel injectors',
      'Exhaust leak before upstream O2 sensor',
    ],
    severity: 'medium',
  },
  {
    code: 'P0172',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'System Too Rich (Bank 1)',
    description:
      'The ECM has subtracted maximum fuel trim because the fuel-air mixture has excessive fuel or insufficient air.',
    symptoms: [
      'Check Engine Light',
      'Black smoke from exhaust',
      'Pungent fuel smell',
      'Fouled spark plugs',
      'Sluggish throttle response',
    ],
    causes: [
      'Leaking fuel injector',
      'Excessive fuel pressure (faulty regulator)',
      'Faulty MAF or MAP sensor reading high',
      'Stuck open EVAP purge valve',
      'Restricted air intake',
    ],
    severity: 'medium',
  },
  {
    code: 'P0174',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'System Too Lean (Bank 2)',
    description:
      'Bank 2 fuel trim indicates an excessively lean air-fuel ratio requiring maximum positive trim correction.',
    symptoms: ['Check Engine Light', 'Hesitation under load', 'Rough idle'],
    causes: [
      'Vacuum leak affecting Bank 2 intake runners',
      'Restricted Bank 2 injectors',
      'MAF sensor contamination',
      'Upstream exhaust leak',
    ],
    severity: 'medium',
  },
  {
    code: 'P0300',
    system: 'Powertrain',
    subsystem: 'Ignition System / Misfire',
    title: 'Random / Multiple Cylinder Misfire Detected',
    description:
      'Crankshaft position sensor variation detects irregular rotational speed fluctuations across multiple random cylinders, indicating widespread misfiring.',
    symptoms: [
      'Flashing Check Engine Light (severe catalyst damage warning)',
      'Severe engine shaking and vibration',
      'Loss of engine power',
      'Fuel smell from exhaust',
    ],
    causes: [
      'Worn or fouled spark plugs',
      'Faulty ignition coils or spark plug wires',
      'Vacuum leak or intake boot tear',
      'Low fuel pressure',
      'Crankshaft position sensor fault',
    ],
    severity: 'critical',
  },
  {
    code: 'P0301',
    system: 'Powertrain',
    subsystem: 'Ignition System / Misfire',
    title: 'Cylinder 1 Misfire Detected',
    description:
      'Specific misfires detected in cylinder 1 based on crankshaft acceleration timing.',
    symptoms: [
      'Check Engine Light (flashing under load)',
      'Noticeable engine stumble/shake',
      'Exhaust pop',
    ],
    causes: [
      'Faulty cylinder 1 spark plug',
      'Defective cylinder 1 ignition coil/lead',
      'Cylinder 1 fuel injector clogged or leaking',
      'Low cylinder 1 compression',
    ],
    severity: 'high',
  },
  {
    code: 'P0302',
    system: 'Powertrain',
    subsystem: 'Ignition System / Misfire',
    title: 'Cylinder 2 Misfire Detected',
    description: 'Specific misfires detected in cylinder 2.',
    symptoms: ['Check Engine Light', 'Engine stutter', 'Vibration at idle'],
    causes: [
      'Cylinder 2 spark plug worn',
      'Cylinder 2 coil failure',
      'Injector fault',
      'Mechanical compression loss',
    ],
    severity: 'high',
  },
  {
    code: 'P0303',
    system: 'Powertrain',
    subsystem: 'Ignition System / Misfire',
    title: 'Cylinder 3 Misfire Detected',
    description: 'Specific misfires detected in cylinder 3.',
    symptoms: ['Check Engine Light', 'Engine stutter', 'Vibration at idle'],
    causes: [
      'Cylinder 3 spark plug worn',
      'Cylinder 3 coil failure',
      'Injector fault',
      'Mechanical compression loss',
    ],
    severity: 'high',
  },
  {
    code: 'P0304',
    system: 'Powertrain',
    subsystem: 'Ignition System / Misfire',
    title: 'Cylinder 4 Misfire Detected',
    description: 'Specific misfires detected in cylinder 4.',
    symptoms: ['Check Engine Light', 'Engine stutter', 'Vibration at idle'],
    causes: [
      'Cylinder 4 spark plug worn',
      'Cylinder 4 coil failure',
      'Injector fault',
      'Mechanical compression loss',
    ],
    severity: 'high',
  },
  {
    code: 'P0335',
    system: 'Powertrain',
    subsystem: 'Ignition System / Crank Position',
    title: 'Crankshaft Position Sensor A Circuit Malfunction',
    description:
      'The ECM has lost the primary engine rotational position signal required for ignition timing and injector pulse sync.',
    symptoms: [
      'Engine cranks but will not start',
      'Engine dies while driving and will not restart until cooled',
      'Check Engine Light',
      'Intermittent tachometer drop to zero',
    ],
    causes: [
      'Defective crankshaft position sensor',
      'Damaged reluctor wheel / trigger wheel',
      'Melted or broken sensor wiring harness',
      'Sensor loose or improperly gapped',
    ],
    severity: 'critical',
  },
  {
    code: 'P0340',
    system: 'Powertrain',
    subsystem: 'Ignition System / Cam Position',
    title: 'Camshaft Position Sensor Circuit Malfunction (Bank 1 or Single Sensor)',
    description:
      'The ECM is not receiving a valid digital or analog pulse train from the Bank 1 camshaft position sensor.',
    symptoms: [
      'Extended crank time before start',
      'Limp home mode',
      'Check Engine Light',
      'Poor acceleration',
    ],
    causes: [
      'Failed camshaft position sensor',
      'Worn timing belt or stretched timing chain causing phase misalignment',
      'Wiring harness damage',
      'Oil sludging on sensor pick-up',
    ],
    severity: 'high',
  },
  {
    code: 'P0401',
    system: 'Powertrain',
    subsystem: 'Auxiliary Emission Controls',
    title: 'Exhaust Gas Recirculation Flow Insufficient Detected',
    description:
      'The differential pressure or temperature change during EGR valve opening is less than the calibrated threshold.',
    symptoms: [
      'Check Engine Light',
      'Engine ping/knock under acceleration',
      'Failed emissions test',
    ],
    causes: [
      'Carbon blockage in EGR passages or intake ports',
      'Faulty EGR valve or solenoid',
      'Cracked or disconnected vacuum hose to EGR',
      'Defective EGR DPFE sensor',
    ],
    severity: 'low',
  },
  {
    code: 'P0420',
    system: 'Powertrain',
    subsystem: 'Catalyst System',
    title: 'Catalyst System Efficiency Below Threshold (Bank 1)',
    description:
      'The switching frequency of downstream oxygen sensor 2 mirrors upstream sensor 1, indicating the catalytic converter has lost oxygen storage capacity.',
    symptoms: [
      'Check Engine Light illuminated',
      'Exhaust odor (sulfur / rotten egg smell)',
      'Failed emissions inspection',
      'Sluggish acceleration if converter is melting or restricted',
    ],
    causes: [
      'Degraded or poisoned catalytic converter',
      'Exhaust leak near downstream O2 sensor',
      'Prolonged engine misfire that overheated catalyst',
      'Contaminated downstream O2 sensor',
    ],
    severity: 'medium',
  },
  {
    code: 'P0430',
    system: 'Powertrain',
    subsystem: 'Catalyst System',
    title: 'Catalyst System Efficiency Below Threshold (Bank 2)',
    description:
      'The Bank 2 catalytic converter oxygen storage efficiency has degraded below emissions compliance limits.',
    symptoms: [
      'Check Engine Light',
      'Failed emissions test',
      'Rotten egg sulfur smell from exhaust',
    ],
    causes: [
      'Bank 2 catalytic converter worn out',
      'Exhaust leak near Bank 2 sensors',
      'Rich/lean running conditions destroying catalyst',
    ],
    severity: 'medium',
  },
  {
    code: 'P0440',
    system: 'Powertrain',
    subsystem: 'Evaporative Emission Control System',
    title: 'Evaporative Emission Control System Malfunction',
    description:
      'The EVAP system monitor failed to maintain a vacuum or purge fuel vapor pressure as commanded.',
    symptoms: ['Check Engine Light', 'Fuel vapor smell around vehicle', 'Failed gas cap test'],
    causes: [
      'Loose, missing, or cracked fuel filler cap',
      'Cracked EVAP vapor line',
      'Faulty purge solenoid or vent valve',
      'Damaged charcoal canister',
    ],
    severity: 'low',
  },
  {
    code: 'P0442',
    system: 'Powertrain',
    subsystem: 'Evaporative Emission Control System',
    title: 'Evaporative Emission Control System Leak Detected (Small Leak)',
    description:
      'The EVAP diagnostic monitor detected a pressure bleed-down equivalent to a small hole (approx 0.040 inch).',
    symptoms: ['Check Engine Light', 'No noticeable driving impact'],
    causes: [
      'Loose gas cap gasket',
      'Hairline crack in rubber vapor hose',
      'Stuck vent valve seal',
      'Corroded filler neck',
    ],
    severity: 'low',
  },
  {
    code: 'P0455',
    system: 'Powertrain',
    subsystem: 'Evaporative Emission Control System',
    title: 'Evaporative Emission Control System Leak Detected (Gross Leak)',
    description:
      'A massive bleed down or total absence of vacuum was measured during the EVAP monitor check.',
    symptoms: ['Check Engine Light', 'Fuel smell'],
    causes: [
      'Fuel cap completely missing or loose',
      'Disconnected EVAP hose under vehicle',
      'EVAP canister cracked or open vent valve',
    ],
    severity: 'low',
  },
  {
    code: 'P0500',
    system: 'Powertrain',
    subsystem: 'Vehicle Speed Control and Idle System',
    title: 'Vehicle Speed Sensor Malfunction',
    description:
      'The ECM is not receiving a reliable speed pulse signal while the vehicle is in gear and engine is revved.',
    symptoms: [
      'Speedometer inoperative or jumping',
      'Harsh automatic transmission shifts',
      'ABS warning light',
      'Cruise control inoperative',
    ],
    causes: [
      'Failed Vehicle Speed Sensor (VSS)',
      'Damaged VSS drive gear in transmission',
      'Harness fault or broken wire',
      'Wheel speed sensor fault (on vehicles using ABS for speed)',
    ],
    severity: 'medium',
  },
  {
    code: 'P0505',
    system: 'Powertrain',
    subsystem: 'Vehicle Speed Control and Idle System',
    title: 'Idle Air Control System Malfunction',
    description: 'Engine idle RPM cannot be regulated within the target RPM window.',
    symptoms: [
      'Engine idle fluctuates or surges',
      'Engine stalls at stoplights',
      'Idle speed excessively high (>1200 RPM)',
    ],
    causes: [
      'Carbon build-up in throttle body or IAC valve',
      'Defective Idle Air Control (IAC) motor',
      'Large intake vacuum leak',
      'Throttle stop screw misadjusted',
    ],
    severity: 'medium',
  },
  {
    code: 'P0700',
    system: 'Powertrain',
    subsystem: 'Transmission Control System',
    title: 'Transmission Control System Malfunction (MIL Request)',
    description:
      'The Transmission Control Module (TCM) has requested the ECM illuminate the Check Engine Light due to an internal gearbox fault.',
    symptoms: [
      'Check Engine Light',
      'Transmission in Limp Mode (locked in 3rd or 4th gear)',
      'Harsh engagement',
      'Shift flares',
    ],
    causes: [
      'TCM has stored specific transmission trouble codes (P07xx, P08xx)',
      'Low transmission fluid level',
      'Faulty shift solenoid or valve body',
    ],
    severity: 'high',
  },
  {
    code: 'P0730',
    system: 'Powertrain',
    subsystem: 'Transmission Control System',
    title: 'Incorrect Gear Ratio',
    description:
      'The transmission input shaft speed does not correspond to output shaft speed for the selected gear, indicating mechanical slipping.',
    symptoms: [
      'Engine revs without accelerating (gear slipping)',
      'Limp mode',
      'Transmission overheating',
    ],
    causes: [
      'Low transmission fluid level or dirty fluid',
      'Worn internal clutches or bands',
      'Defective shift solenoids',
      'Internal hydraulic pressure loss',
    ],
    severity: 'critical',
  },
  {
    code: 'C0035',
    system: 'Chassis',
    subsystem: 'Antilock Brake System (ABS)',
    title: 'Left Front Wheel Speed Sensor Circuit Malfunction',
    description:
      'The ABS module is not receiving a valid pulse frequency from the left front wheel speed sensor.',
    symptoms: [
      'ABS and Traction Control warning lights illuminated',
      'Premature ABS activation during gentle braking',
      'Hill hold inoperative',
    ],
    causes: [
      'Damaged left front wheel speed sensor or tone ring',
      'Broken sensor wire from steering movements',
      'Debris or metal shavings on magnetic encoder',
      'Wheel bearing play',
    ],
    severity: 'medium',
  },
  {
    code: 'C0040',
    system: 'Chassis',
    subsystem: 'Antilock Brake System (ABS)',
    title: 'Right Front Wheel Speed Sensor Circuit Malfunction',
    description:
      'The ABS module detects an open circuit, short, or missing signal from the right front wheel speed sensor.',
    symptoms: ['ABS warning light', 'Stability control disabled'],
    causes: [
      'Right front sensor failure',
      'Tone ring damage or corrosion',
      'Connector pin fretting',
    ],
    severity: 'medium',
  },
  {
    code: 'C0050',
    system: 'Chassis',
    subsystem: 'Antilock Brake System (ABS)',
    title: 'Right Rear Wheel Speed Sensor Circuit Malfunction',
    description:
      'The ABS module detected erratic or absent speed signal from the right rear sensor.',
    symptoms: ['ABS warning light', 'TCS disabled'],
    causes: ['Sensor fault', 'Tone ring contamination', 'Harness cut'],
    severity: 'medium',
  },
  {
    code: 'B0001',
    system: 'Body',
    subsystem: 'Supplemental Restraint System (SRS)',
    title: 'Driver Frontal Stage 1 Deployment Control',
    description:
      'Resistance in the driver frontal airbag stage 1 squib circuit is out of specified range.',
    symptoms: ['Airbag / SRS warning light on continuously', 'Airbag system disabled in collision'],
    causes: [
      'Defective clockspring / spiral cable behind steering wheel',
      'Loose yellow SRS connector',
      'Faulty airbag squib',
    ],
    severity: 'critical',
  },
  {
    code: 'B0028',
    system: 'Body',
    subsystem: 'Supplemental Restraint System (SRS)',
    title: 'Right Side Airbag Deployment Control',
    description:
      'Circuit resistance out of range for the passenger side curtain or seat thorax airbag.',
    symptoms: ['SRS warning light on'],
    causes: [
      'Loose connector under passenger seat',
      'Seat adjustment harness strain',
      'Defective side squib',
    ],
    severity: 'critical',
  },
  {
    code: 'U0100',
    system: 'Network',
    subsystem: 'CAN Bus Communication',
    title: 'Lost Communication With Engine Control Module (ECM/PCM)',
    description:
      'Other control modules on the CAN bus (TCM, ABS, BCM) have ceased receiving periodic heartbeat messages from the ECM.',
    symptoms: [
      'Multiple warning lights illuminated (Engine, ABS, Airbag)',
      'No-crank / no-start condition',
      'Transmission defaults to limp mode',
      'Loss of electronic power steering',
    ],
    causes: [
      'Blown ECM power fuse or failed main relay',
      'CAN High or CAN Low bus wire shorted to ground or open',
      'Poor ECM chassis ground connection',
      'Internal ECM hardware failure',
    ],
    severity: 'critical',
  },
  {
    code: 'U0101',
    system: 'Network',
    subsystem: 'CAN Bus Communication',
    title: 'Lost Communication with Transmission Control Module (TCM)',
    description: 'ECM and other modules have lost high-speed CAN communication with the TCM.',
    symptoms: [
      'Transmission locked in limp mode',
      'PRNDL indicator blank or flashing',
      'Harsh shift into gear',
    ],
    causes: [
      'TCM power supply/ground failure',
      'Connector corrosion at transmission harness',
      'CAN bus communication wire fault',
      'Defective TCM',
    ],
    severity: 'high',
  },
  {
    code: 'U0121',
    system: 'Network',
    subsystem: 'CAN Bus Communication',
    title: 'Lost Communication With Anti-Lock Brake System (ABS) Control Module',
    description: 'The ABS module heartbeat frame has timed out on the powertrain CAN network.',
    symptoms: [
      'ABS, Brake, and Stability Control lights on',
      'Speedometer inoperative on CAN-derived vehicles',
      'Odometer not advancing',
    ],
    causes: [
      'Blown ABS pump/module fuse',
      'Corroded ABS module multi-pin connector',
      'Damaged twisted pair CAN wiring',
      'Failed ABS module electronic control unit',
    ],
    severity: 'high',
  },
  {
    code: 'P2002',
    system: 'Powertrain',
    subsystem: 'Diesel Exhaust Aftertreatment',
    title: 'Diesel Particulate Filter Efficiency Below Threshold (Bank 1)',
    description:
      'The differential pressure across the diesel particulate filter (DPF) indicates soot accumulation or filter substrate breakdown below required emissions limits.',
    symptoms: [
      'DPF warning light on',
      'Engine in limp-home mode',
      'Reduced fuel economy',
      'Frequent regeneration cycles',
    ],
    causes: [
      'Soot or ash saturated DPF core',
      'Differential pressure sensor failure or blocked sensing lines',
      'Exhaust temperature sensor malfunction',
      'Failed automatic regeneration cycle',
    ],
    severity: 'high',
  },
  {
    code: 'P2015',
    system: 'Powertrain',
    subsystem: 'Intake Manifold Runner Control',
    title: 'Intake Manifold Runner Position Sensor/Switch Circuit Range/Performance',
    description:
      'The intake manifold tumble flap or swirl flap position feedback sensor signal is out of calibrated range compared to actuator command.',
    symptoms: [
      'Check Engine Light on',
      'Loss of low-RPM torque',
      'Rough idle or engine hesitation',
    ],
    causes: [
      'Worn flap shaft stop bumper or excessive mechanical play',
      'Intake manifold runner flap actuator motor failure',
      'Carbon build-up in intake manifold ports',
      'Faulty position potentiometer',
    ],
    severity: 'medium',
  },
  {
    code: 'P2187',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'System Too Lean at Idle (Bank 1)',
    description:
      'The oxygen or air-fuel ratio sensor detects an excessively lean mixture at idle that exceeds fuel trim adaptation limits.',
    symptoms: [
      'Rough or hunting idle',
      'Engine stalling at traffic lights',
      'Check Engine Light illuminated',
    ],
    causes: [
      'Unmetered vacuum leak (PCV valve diaphragm, intake manifold gasket)',
      'Faulty purge valve stuck open',
      'Low fuel delivery pressure at idle',
      'Dirty or faulty MAF sensor',
    ],
    severity: 'medium',
  },
  {
    code: 'P2188',
    system: 'Powertrain',
    subsystem: 'Fuel and Air Metering',
    title: 'System Too Rich at Idle (Bank 1)',
    description:
      'The oxygen sensor detects an excessively rich mixture at idle that the ECU cannot trim back sufficiently.',
    symptoms: ['Strong unburnt fuel odor from exhaust', 'Sooty black spark plugs', 'Unstable idle'],
    causes: [
      'Leaking fuel injector',
      'Faulty fuel pressure regulator (high fuel rail pressure)',
      'Stuck open canister purge valve delivering fuel vapor',
      'Restricted engine air intake',
    ],
    severity: 'medium',
  },
  {
    code: 'C0031',
    system: 'Chassis',
    subsystem: 'Wheel Speed Sensors',
    title: 'Left Front Wheel Speed Sensor Malfunction',
    description:
      'The ABS module detects an erratic or absent signal frequency from the left front tone ring/magnetic encoder.',
    symptoms: [
      'ABS and Traction Control lights illuminated',
      'Premature ABS pulsation on light braking',
    ],
    causes: [
      'Contaminated magnetic reluctor ring on wheel bearing',
      'Damaged wheel speed sensor cable or connector',
      'Defective Hall-effect speed sensor',
    ],
    severity: 'medium',
  },
  {
    code: 'C0045',
    system: 'Chassis',
    subsystem: 'Brake Hydraulic System',
    title: 'Brake Pressure Sensor Circuit Malfunction',
    description:
      'The master cylinder hydraulic line pressure transducer reports an impossible voltage offset or open circuit.',
    symptoms: ['Stability control unavailable', 'ABS warning chime and dash message'],
    causes: [
      'Faulty master cylinder pressure transducer',
      'Hydraulic unit wiring harness fault',
      'Brake pedal travel sensor misalignment',
    ],
    severity: 'high',
  },
  {
    code: 'B0010',
    system: 'Body',
    subsystem: 'Supplemental Restraint System (SRS)',
    title: 'Driver Front Airbag Squib Circuit 1 Open',
    description:
      'The restraint control module detects an open circuit or high loop resistance across the driver airbag detonator circuit.',
    symptoms: ['Airbag / SRS warning lamp permanently lit', 'Airbag safety system disabled'],
    causes: [
      'Clock spring (spiral cable) fractured inside steering column',
      'Driver airbag connector disconnected or unlatched',
      'Faulty airbag igniter squib',
    ],
    severity: 'critical',
  },
  {
    code: 'B0020',
    system: 'Body',
    subsystem: 'Supplemental Restraint System (SRS)',
    title: 'Left Side Airbag Deployment Control Malfunction',
    description:
      'SRS module detects an open or short circuit on the left side thorax or curtain airbag deployment stage.',
    symptoms: ['SRS warning indicator illuminated'],
    causes: [
      'Under-seat wiring harness connector strain or oxidation',
      'Curtain airbag connection displaced',
      'Side impact satellite crash sensor fault',
    ],
    severity: 'critical',
  },
  {
    code: 'U0001',
    system: 'Network',
    subsystem: 'CAN Bus Communication',
    title: 'High Speed CAN Communication Bus Malfunction',
    description:
      'The primary high-speed Controller Area Network (CAN) bus is open, shorted together, or shorted to power/ground.',
    symptoms: [
      'Multiple dashboard warning lights (Engine, ABS, Airbag, Transmission)',
      'Gauges drop to zero or sweep erratically',
      'Engine will not crank or start',
    ],
    causes: [
      'Shorted CAN-High or CAN-Low twisted pair wiring',
      'Missing 120-ohm terminating resistor in ECM or gateway module',
      'Water ingress in main cabin junction block or gateway',
    ],
    severity: 'critical',
  },
  {
    code: 'U0140',
    system: 'Network',
    subsystem: 'CAN Bus Communication',
    title: 'Lost Communication With Body Control Module (BCM)',
    description:
      'Periodic heartbeat telegrams from the central Body Control Module have timed out on the vehicle network bus.',
    symptoms: [
      'Interior lighting, power locks, or wipers inoperative',
      'Keyless ignition or immobilizer fault',
    ],
    causes: [
      'BCM main power feed fuse blown',
      'Corroded ground point under dashboard',
      'CAN transceiver fault in BCM',
    ],
    severity: 'high',
  },
  {
    code: 'U0155',
    system: 'Network',
    subsystem: 'CAN Bus Communication',
    title: 'Lost Communication With Instrument Panel Cluster (IPC)',
    description:
      'Diagnostic gateway and control modules cannot communicate with the instrument cluster display module.',
    symptoms: [
      'Dead dashboard gauge needles and blank LCD screens',
      'Turn indicator tick sound inoperative',
    ],
    causes: [
      'Instrument cluster harness unclipped',
      'Internal solder joint fracture in cluster motherboard',
      'Cluster power supply drop',
    ],
    severity: 'high',
  },
]

/**
 * Deduplicated Map for O(1) exact code lookups.
 * Enforces "A fault code that was found no longer has two".
 */
const DTC_MAP = new Map<string, DtcCodeEntry>(
  COMMON_DTC_CODES.map((entry) => [entry.code.toUpperCase(), entry])
)

/** Storage key for browser recent lookups (Strict clean-room branding) */
export const RECENT_DTC_STORAGE_KEY = 'wrmspro.faultCodes.recent'

/**
 * Standard SAE J2012 structural decoding for any valid OBD-II code.
 * Used when a code is not in the explicit dictionary.
 */
export function decodeGenericDtc(code: string): DtcCodeEntry {
  const norm = code.trim().toUpperCase()
  const existing = DTC_MAP.get(norm)
  if (existing) return existing

  const prefix = norm[0]
  let system: DtcCodeEntry['system'] = 'Powertrain'
  if (prefix === 'C') system = 'Chassis'
  else if (prefix === 'B') system = 'Body'
  else if (prefix === 'U') system = 'Network'

  const secondChar = norm[1]
  const isGeneric = secondChar === '0' || secondChar === '2'

  const thirdChar = norm[2]
  let subsystem = 'Electronic Control Unit'
  if (prefix === 'P') {
    switch (thirdChar) {
      case '0':
      case '1':
      case '2':
        subsystem = 'Fuel and Air Metering'
        break
      case '3':
        subsystem = 'Ignition System or Engine Misfire'
        break
      case '4':
        subsystem = 'Auxiliary Emission Controls'
        break
      case '5':
        subsystem = 'Vehicle Speed / Idle Speed Controls'
        break
      case '6':
        subsystem = 'Computer and Output Circuits'
        break
      case '7':
      case '8':
        subsystem = 'Transmission and Gearbox'
        break
      default:
        subsystem = 'Powertrain System'
    }
  } else if (prefix === 'C') {
    subsystem = 'Braking / ABS / Stability / Steering'
  } else if (prefix === 'B') {
    subsystem = 'Airbags / Interior / Lighting / Comfort'
  } else if (prefix === 'U') {
    subsystem = 'CAN Bus / Network Communications'
  }

  return {
    code: norm,
    system,
    subsystem: isGeneric ? `Generic ${subsystem}` : `Manufacturer-Specific ${subsystem}`,
    title: isGeneric
      ? `Standard SAE/ISO Diagnostic Trouble Code ${norm}`
      : `Manufacturer Proprietary Code ${norm}`,
    description: `Diagnostic Trouble Code ${norm} registered in ${system} controller (${subsystem}). Consult vehicle workshop manual or diagnostic scan tool for manufacturer-specific test procedures.`,
    symptoms: [
      'Warning light illuminated on instrument cluster',
      'Possible drivability or functional degradation',
    ],
    causes: [
      'Sensor out of calibrated range',
      'Wiring harness or connector fault',
      'Mechanical or electrical subsystem fault',
    ],
    severity: prefix === 'P' || prefix === 'U' ? 'medium' : 'low',
  }
}

/**
 * Fast search by code, title, description, or subsystem.
 */
export function searchDtcDictionary(query: string, limit = 20): DtcCodeEntry[] {
  const q = query.trim().toUpperCase()
  if (!q) return COMMON_DTC_CODES.slice(0, limit)

  // If query looks like an exact code pattern:
  if (/^[PCBU][0-3][0-9A-F]{1,4}$/i.test(q)) {
    const direct = DTC_MAP.get(q)
    if (direct) {
      return [direct]
    }
    if (q.length === 5) {
      return [decodeGenericDtc(q)]
    }
  }

  const results: DtcCodeEntry[] = []
  for (const entry of COMMON_DTC_CODES) {
    if (
      entry.code.includes(q) ||
      entry.title.toUpperCase().includes(q) ||
      entry.subsystem.toUpperCase().includes(q) ||
      entry.description.toUpperCase().includes(q) ||
      entry.causes.some((c) => c.toUpperCase().includes(q))
    ) {
      results.push(entry)
      if (results.length >= limit) break
    }
  }

  // If no direct dictionary match but looks like a 5-char code, decode it
  if (results.length === 0 && /^[PCBU][0-3][0-9A-F]{3}$/i.test(q)) {
    results.push(decodeGenericDtc(q))
  }

  // Strict deduplication: A fault code that was found no longer has two
  const seen = new Set<string>()
  const uniqueResults: DtcCodeEntry[] = []
  for (const r of results) {
    const codeKey = r.code.toUpperCase()
    if (!seen.has(codeKey)) {
      seen.add(codeKey)
      uniqueResults.push(r)
    }
  }

  return uniqueResults
}
