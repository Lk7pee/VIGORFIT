import type { Equipment, Muscle } from './model'

type Pattern = 'push' | 'pull' | 'overhead' | 'vertical' | 'squat' | 'hinge' | 'pressIsolation' | 'raise' | 'curl' | 'extend' | 'kneeCurl' | 'kneeExtend' | 'hipAbduct' | 'hipAdduct' | 'calf' | 'core'
export type Exercise = {
  id: string; name: string; muscle: Muscle; secondary: Muscle[]; equipment: Equipment
  pattern: Pattern; execution: string; breathing: string; caution: string
}

function exercise(id: string, name: string, muscle: Muscle, secondary: Muscle[], equipment: Equipment,
  pattern: Pattern, execution: string, caution: string): Exercise {
  return { id, name, muscle, secondary, equipment, pattern, execution, caution,
    breathing: pattern === 'core' ? 'Respire continuamente durante a série.' : 'Expire na fase de esforço e inspire no retorno controlado.' }
}

export const catalog = [
  exercise('chest-press', 'Supino máquina (chest press)', 'chest', ['triceps', 'shoulders'], 'machine', 'push', 'Ajuste o assento até as alças ficarem na linha do peito. Empurre à frente e retorne devagar.', 'Apoie as costas e use uma amplitude confortável.'),
  exercise('peck-deck', 'Peck deck', 'chest', ['shoulders'], 'machine', 'pressIsolation', 'Feche as alavancas à frente do peito, mantendo os cotovelos levemente flexionados.', 'Evite levar os braços muito atrás do tronco.'),
  exercise('cable-press', 'Supino na polia', 'chest', ['triceps', 'shoulders'], 'cable', 'push', 'Com um pé à frente, empurre as alças na linha do peito e volte com controle.', 'Mantenha os punhos alinhados e o tronco firme.'),
  exercise('push-up', 'Flexão de braços', 'chest', ['triceps', 'shoulders', 'core'], 'bodyweight', 'push', 'Apoie as mãos abaixo dos ombros e aproxime o peito do chão de forma controlada.', 'Eleve as mãos em um apoio firme se precisar reduzir a dificuldade.'),
  exercise('db-press', 'Supino com halteres', 'chest', ['triceps', 'shoulders'], 'dumbbell', 'push', 'Deite em um banco estável e empurre os halteres a partir da linha do peito.', 'Mantenha os pés firmes e evite forçar o fundo do movimento.'),
  exercise('barbell-press', 'Supino com barra livre', 'chest', ['triceps', 'shoulders'], 'barbell', 'push', 'Com uma estrutura de segurança, desça a barra até a região do peito e empurre com controle.', 'Use travas de segurança e auxílio quando necessário.'),
  exercise('lat-pull', 'Puxada frontal', 'back', ['biceps', 'shoulders'], 'cable', 'vertical', 'Fixe as coxas e puxe a alça em direção à parte superior do peito.', 'Evite inclinar demais o tronco ou puxar atrás da nuca.'),
  exercise('lat-machine', 'Puxada articulada', 'back', ['biceps', 'shoulders'], 'machine', 'vertical', 'Ajuste o assento, segure as alças e puxe os cotovelos para baixo.', 'Não use impulso nem force a amplitude.'),
  exercise('row-machine', 'Remada articulada', 'back', ['biceps', 'shoulders'], 'machine', 'pull', 'Com o peito apoiado, traga as alças em direção às costelas.', 'Retorne sem perder o apoio do tronco.'),
  exercise('low-row', 'Remada baixa', 'back', ['biceps', 'shoulders'], 'cable', 'pull', 'Com joelhos ligeiramente dobrados, traga a alça na direção do abdômen.', 'Mantenha o tronco estável durante a puxada.'),
  exercise('db-row', 'Remada unilateral com halter', 'back', ['biceps', 'shoulders'], 'dumbbell', 'pull', 'Apoie uma mão em um banco firme e leve o cotovelo em direção ao quadril.', 'Evite girar o tronco para completar a repetição.'),
  exercise('body-row', 'Remada invertida', 'back', ['biceps', 'shoulders', 'core'], 'bodyweight', 'pull', 'Com uma barra fixa em suporte próprio, aproxime o peito do apoio e retorne devagar.', 'Use apenas uma estrutura projetada para sustentar o corpo.'),
  exercise('shoulder-press', 'Desenvolvimento máquina', 'shoulders', ['triceps'], 'machine', 'overhead', 'Ajuste o banco e empurre as alças para cima com os antebraços alinhados.', 'Evite arquear a lombar ou elevar os ombros.'),
  exercise('db-overhead', 'Desenvolvimento com halteres', 'shoulders', ['triceps'], 'dumbbell', 'overhead', 'Empurre os halteres a partir da linha dos ombros, com controle.', 'Pare antes de compensar com a lombar.'),
  exercise('db-lateral', 'Elevação lateral com halteres', 'shoulders', [], 'dumbbell', 'raise', 'Eleve os braços lateralmente até a altura confortável e desça devagar.', 'Mantenha os cotovelos macios e evite balançar.'),
  exercise('cable-lateral', 'Elevação lateral na polia', 'shoulders', [], 'cable', 'raise', 'Com a polia baixa, leve o braço para o lado e retorne com controle.', 'Evite encolher o ombro durante a subida.'),
  exercise('machine-lateral', 'Elevação lateral na máquina', 'shoulders', [], 'machine', 'raise', 'Ajuste o assento e levante as almofadas com a parte lateral dos braços.', 'Evite apoiar o peso com o pescoço.'),
  exercise('machine-curl', 'Rosca máquina', 'biceps', [], 'machine', 'curl', 'Apoie os braços e flexione os cotovelos para aproximar as alças.', 'Evite relaxar bruscamente no retorno.'),
  exercise('db-curl', 'Rosca com halteres', 'biceps', [], 'dumbbell', 'curl', 'Flexione os cotovelos com os braços ao lado do tronco.', 'Mantenha o tronco estável e os punhos alinhados.'),
  exercise('cable-curl', 'Rosca na polia', 'biceps', [], 'cable', 'curl', 'Com a polia baixa, flexione os cotovelos e mantenha os braços perto do corpo.', 'Evite levar os ombros para a frente.'),
  exercise('triceps', 'Tríceps na polia', 'triceps', [], 'cable', 'extend', 'Mantenha os cotovelos próximos ao tronco e estenda os antebraços em direção ao chão.', 'Não use o peso do tronco para mover a carga.'),
  exercise('triceps-machine', 'Extensão de tríceps na máquina', 'triceps', [], 'machine', 'extend', 'Ajuste o apoio dos braços e estenda os cotovelos de forma controlada.', 'Evite travar os cotovelos no final.'),
  exercise('triceps-db', 'Tríceps com halter deitado', 'triceps', [], 'dumbbell', 'extend', 'Deitado em banco, flexione e estenda os cotovelos com os braços estáveis.', 'Mantenha a carga em uma trajetória que não passe sobre o rosto.'),
  exercise('leg-press', 'Leg press', 'quads', ['glutes', 'adductors'], 'machine', 'squat', 'Mantenha os pés bem apoiados e dobre os joelhos até onde a pelve permanecer no encosto.', 'Ajuste as travas e evite estender os joelhos com impacto.'),
  exercise('hack', 'Agachamento hack', 'quads', ['glutes', 'adductors'], 'machine', 'squat', 'Apoie as costas no encosto e dobre os joelhos no mesmo sentido dos pés.', 'Ajuste a trava de segurança e use uma amplitude confortável.'),
  exercise('goblet', 'Agachamento com halter', 'quads', ['glutes', 'adductors', 'core'], 'dumbbell', 'squat', 'Segure o halter junto ao peito e dobre quadris e joelhos juntos.', 'Apoie o pé inteiro e controle a descida.'),
  exercise('barbell-squat', 'Agachamento com barra livre', 'quads', ['glutes', 'adductors', 'core'], 'barbell', 'squat', 'Com um rack ajustado, dobre joelhos e quadris mantendo a barra estável.', 'Ajuste as travas de segurança antes da série.'),
  exercise('chair-squat', 'Agachamento para cadeira', 'quads', ['glutes', 'adductors'], 'bodyweight', 'squat', 'Aproxime o quadril de uma cadeira firme e levante com os pés apoiados.', 'Use um assento que não se desloque.'),
  exercise('leg-extension', 'Cadeira extensora', 'quads', [], 'machine', 'kneeExtend', 'Alinhe o eixo com o joelho e eleve a almofada ao estender as pernas.', 'Controle a volta e evite trancos.'),
  exercise('lying-curl', 'Mesa flexora', 'hamstrings', [], 'machine', 'kneeCurl', 'Ajuste a almofada acima dos calcanhares e dobre os joelhos.', 'Mantenha a pelve apoiada.'),
  exercise('seated-curl', 'Cadeira flexora', 'hamstrings', [], 'machine', 'kneeCurl', 'Ajuste o apoio das coxas e puxe o rolo flexionando os joelhos.', 'Mantenha as costas apoiadas.'),
  exercise('slider-curl', 'Flexão de joelhos deslizante', 'hamstrings', ['glutes', 'core'], 'bodyweight', 'kneeCurl', 'Deite com os calcanhares num apoio deslizante e puxe os pés para perto do quadril.', 'Diminua a amplitude se perder o controle da pelve.'),
  exercise('db-hinge', 'Levantamento romeno com halteres', 'hamstrings', ['glutes', 'core'], 'dumbbell', 'hinge', 'Leve o quadril para trás e deslize os halteres perto das coxas.', 'Pare a descida quando perder a posição estável da coluna.'),
  exercise('hip-thrust', 'Elevação pélvica na máquina', 'glutes', ['hamstrings', 'core'], 'machine', 'hinge', 'Com os pés firmes, eleve o quadril contra o apoio da máquina.', 'Termine o movimento com os glúteos, evitando compensar com a lombar.'),
  exercise('bridge', 'Ponte de glúteos', 'glutes', ['hamstrings', 'core'], 'bodyweight', 'hinge', 'Deite de costas, firme os pés e eleve o quadril devagar.', 'Mantenha as costelas baixas e evite arquear a lombar.'),
  exercise('pull-through', 'Extensão de quadril na polia', 'glutes', ['hamstrings', 'core'], 'cable', 'hinge', 'De costas para a polia baixa, leve o quadril para trás e volte à posição em pé.', 'Evite puxar a corda com os braços.'),
  exercise('abduction', 'Cadeira abdutora', 'glutes', [], 'machine', 'hipAbduct', 'Apoie as costas e abra as pernas contra as almofadas.', 'Controle o retorno e evite inclinar o tronco.'),
  exercise('adduction', 'Cadeira adutora', 'adductors', [], 'machine', 'hipAdduct', 'Aproxime as coxas com os pés apoiados.', 'Ajuste a abertura inicial a uma amplitude confortável.'),
  exercise('calf-machine', 'Panturrilha máquina', 'calves', [], 'machine', 'calf', 'Eleve os calcanhares apoiando a parte dianteira dos pés, depois desça devagar.', 'Evite quicar no final da descida.'),
  exercise('calf-floor', 'Elevação de panturrilhas', 'calves', [], 'bodyweight', 'calf', 'Em pé e com apoio para equilíbrio, eleve e abaixe os calcanhares.', 'Mantenha o peso distribuído pela frente dos pés.'),
  exercise('dead-bug', 'Dead bug', 'core', [], 'bodyweight', 'core', 'Deitado, estenda lentamente braço e perna opostos e alterne os lados.', 'Encurte a amplitude se perder o contato da lombar com o chão.'),
  exercise('crunch', 'Abdominal na máquina', 'core', [], 'machine', 'core', 'Ajuste o assento e aproxime as costelas da pelve em movimento curto.', 'Evite puxar a cabeça para a frente.'),
  exercise('cable-core', 'Abdominal na polia', 'core', [], 'cable', 'core', 'Segure a corda junto à cabeça e aproxime as costelas da pelve.', 'Mantenha o quadril estável e evite usar os braços.'),
]

export const exercisesById = new Map(catalog.map((item) => [item.id, item]))
export const gymEquipment = catalog.filter((item) => item.equipment === 'machine' || item.equipment === 'cable')
