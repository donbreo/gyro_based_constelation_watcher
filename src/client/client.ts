import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import Stats from 'three/examples/jsm/libs/stats.module.js'
import { GUI } from 'dat.gui'
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'

interface Star {
    id: number
    name: string
    gLon: number
    gLat: number
    mag: number
    spectralClass: string
    v: THREE.Vector3
}

interface Constellation {
    name: string
    center: THREE.Vector3
}

const scene = new THREE.Scene()

const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 1, 1000)
camera.position.z = 2

const renderer = new THREE.WebGLRenderer()
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setAnimationLoop(animate)
document.body.appendChild(renderer.domElement)

const labelRenderer = new CSS2DRenderer()
labelRenderer.setSize(window.innerWidth, window.innerHeight)
labelRenderer.domElement.style.position = 'absolute'
labelRenderer.domElement.style.top = '0px'
labelRenderer.domElement.style.pointerEvents = 'none'
document.body.appendChild(labelRenderer.domElement)

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.zoomSpeed = 4

const clock = new THREE.Clock()

const gyroEuler = new THREE.Euler()
const gyroQuat0 = new THREE.Quaternion()
const gyroQuat1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5))
const gyroZee = new THREE.Vector3(0, 0, 1)

let isGyroEnabled = false
let hasGyroData = false
let gyroAlpha = 0
let gyroBeta = 0
let gyroGamma = 0
let screenOrientation = 0
let gyroDataTimeoutId: number | null = null

const movementState = {
    forward: false,
    back: false,
    left: false,
    right: false,
    up: false,
    down: false,
}

const movementSpeed = 18

const gyroStatus = document.createElement('div')
gyroStatus.textContent = 'Gyroscope: off'
gyroStatus.style.position = 'fixed'
gyroStatus.style.left = '12px'
gyroStatus.style.top = '12px'
gyroStatus.style.padding = '6px 10px'
gyroStatus.style.fontFamily = 'sans-serif'
gyroStatus.style.fontSize = '12px'
gyroStatus.style.color = '#ffffff'
gyroStatus.style.background = 'rgba(0, 0, 0, 0.5)'
gyroStatus.style.border = '1px solid rgba(255, 255, 255, 0.45)'
gyroStatus.style.borderRadius = '8px'
gyroStatus.style.zIndex = '20'
gyroStatus.style.pointerEvents = 'none'
document.body.appendChild(gyroStatus)

const gyroButton = document.createElement('button')
gyroButton.textContent = 'Enable Gyroscope'
gyroButton.style.position = 'fixed'
gyroButton.style.left = '12px'
gyroButton.style.top = '52px'
gyroButton.style.padding = '8px 12px'
gyroButton.style.fontFamily = 'sans-serif'
gyroButton.style.fontSize = '13px'
gyroButton.style.color = '#ffffff'
gyroButton.style.background = 'rgba(12, 28, 58, 0.75)'
gyroButton.style.border = '1px solid rgba(255, 255, 255, 0.5)'
gyroButton.style.borderRadius = '8px'
gyroButton.style.zIndex = '21'
document.body.appendChild(gyroButton)

function updateGyroStatus(message?: string) {
    if (message) {
        gyroStatus.textContent = message
        return
    }
    gyroStatus.textContent = isGyroEnabled ? 'Gyroscope: on' : 'Gyroscope: off'
}

function getScreenOrientationRad() {
    const orientation = window.screen.orientation
        ? window.screen.orientation.angle
        : Number((window as any).orientation || 0)
    return THREE.MathUtils.degToRad(orientation)
}

function setCameraQuaternionFromGyro(
    quaternion: THREE.Quaternion,
    alpha: number,
    beta: number,
    gamma: number,
    orient: number
) {
    gyroEuler.set(beta, alpha, -gamma, 'YXZ')
    quaternion.setFromEuler(gyroEuler)
    quaternion.multiply(gyroQuat1)
    quaternion.multiply(gyroQuat0.setFromAxisAngle(gyroZee, -orient))
}

function onDeviceOrientation(event: DeviceOrientationEvent) {
    if (event.alpha === null || event.beta === null || event.gamma === null) {
        return
    }

    hasGyroData = true
    gyroAlpha = THREE.MathUtils.degToRad(event.alpha)
    gyroBeta = THREE.MathUtils.degToRad(event.beta)
    gyroGamma = THREE.MathUtils.degToRad(event.gamma)

    if (isGyroEnabled) {
        updateGyroStatus('Gyroscope: on')
    }
}

function clearGyroDataTimeout() {
    if (gyroDataTimeoutId !== null) {
        window.clearTimeout(gyroDataTimeoutId)
        gyroDataTimeoutId = null
    }
}

function scheduleGyroDataTimeout() {
    clearGyroDataTimeout()
    hasGyroData = false
    gyroDataTimeoutId = window.setTimeout(() => {
        if (isGyroEnabled && !hasGyroData) {
            updateGyroStatus('Gyroscope: blocked or unavailable')
        }
    }, 2000)
}

async function checkAndroidSensorAccess() {
    const navWithPermissions = navigator as Navigator & {
        permissions?: {
            query?: (descriptor: PermissionDescriptor) => Promise<{ state: string }>
        }
    }

    if (!navWithPermissions.permissions?.query) {
        return true
    }

    const sensorNames = ['accelerometer', 'gyroscope']
    for (const sensor of sensorNames) {
        try {
            const result = await navWithPermissions.permissions.query({
                name: sensor as PermissionName,
            })
            if (result.state === 'denied') {
                updateGyroStatus(`Gyroscope: ${sensor} denied`)
                return false
            }
        } catch {
            // Some browsers throw for unknown sensor names in Permissions API.
        }
    }

    return true
}

function startGyroscope() {
    window.addEventListener('deviceorientation', onDeviceOrientation, true)
    window.addEventListener('orientationchange', onOrientationChange)
    onOrientationChange()
    scheduleGyroDataTimeout()
    isGyroEnabled = true
    controls.enabled = false
    updateGyroStatus()
    gyroButton.textContent = 'Disable Gyroscope'
}

function stopGyroscope() {
    window.removeEventListener('deviceorientation', onDeviceOrientation, true)
    window.removeEventListener('orientationchange', onOrientationChange)
    clearGyroDataTimeout()
    isGyroEnabled = false
    controls.enabled = true
    updateGyroStatus()
    gyroButton.textContent = 'Enable Gyroscope'
}

async function toggleGyroscope() {
    if (isGyroEnabled) {
        stopGyroscope()
        return
    }

    if (!window.isSecureContext) {
        updateGyroStatus('Gyroscope: requires HTTPS')
        return
    }

    if (typeof DeviceOrientationEvent === 'undefined') {
        updateGyroStatus('Gyroscope: unsupported browser')
        return
    }

    const gyroEvent = DeviceOrientationEvent as any
    if (typeof gyroEvent.requestPermission === 'function') {
        const permission = await gyroEvent.requestPermission()
        if (permission !== 'granted') {
            updateGyroStatus('Gyroscope: permission denied')
            return
        }
    } else {
        const hasAndroidSensorAccess = await checkAndroidSensorAccess()
        if (!hasAndroidSensorAccess) {
            return
        }
    }

    startGyroscope()
}

function onOrientationChange() {
    screenOrientation = getScreenOrientationRad()
}

gyroButton.addEventListener('click', () => {
    toggleGyroscope().catch(() => {
        updateGyroStatus('Gyroscope: unavailable')
    })
})

function bindPressState(button: HTMLButtonElement, key: keyof typeof movementState) {
    const pressStart = (event: Event) => {
        event.preventDefault()
        movementState[key] = true
    }

    const pressEnd = (event: Event) => {
        event.preventDefault()
        movementState[key] = false
    }

    button.addEventListener('touchstart', pressStart, { passive: false })
    button.addEventListener('touchend', pressEnd)
    button.addEventListener('touchcancel', pressEnd)
    button.addEventListener('mousedown', pressStart)
    button.addEventListener('mouseup', pressEnd)
    button.addEventListener('mouseleave', pressEnd)
}

const movementPanel = document.createElement('div')
movementPanel.style.position = 'fixed'
movementPanel.style.right = '12px'
movementPanel.style.bottom = '12px'
movementPanel.style.display = 'grid'
movementPanel.style.gridTemplateColumns = 'repeat(3, 56px)'
movementPanel.style.gridTemplateRows = 'repeat(3, 56px)'
movementPanel.style.gap = '8px'
movementPanel.style.zIndex = '21'

function createMoveButton(label: string, key: keyof typeof movementState) {
    const button = document.createElement('button')
    button.textContent = label
    button.style.fontSize = '18px'
    button.style.fontWeight = '700'
    button.style.color = '#ffffff'
    button.style.background = 'rgba(10, 18, 42, 0.72)'
    button.style.border = '1px solid rgba(255, 255, 255, 0.45)'
    button.style.borderRadius = '10px'
    button.style.touchAction = 'none'
    bindPressState(button, key)
    return button
}

const blank = document.createElement('div')
const upButton = createMoveButton('↑', 'forward')
const upMoveButton = createMoveButton('⤒', 'up')
const leftButton = createMoveButton('←', 'left')
const downButton = createMoveButton('↓', 'back')
const rightButton = createMoveButton('→', 'right')
const downMoveButton = createMoveButton('⤓', 'down')

movementPanel.appendChild(blank.cloneNode())
movementPanel.appendChild(upButton)
movementPanel.appendChild(upMoveButton)
movementPanel.appendChild(leftButton)
movementPanel.appendChild(downButton)
movementPanel.appendChild(rightButton)
movementPanel.appendChild(blank.cloneNode())
movementPanel.appendChild(downMoveButton)
movementPanel.appendChild(blank.cloneNode())
document.body.appendChild(movementPanel)

function updateGyroAndMovement(delta: number) {
    if (!isGyroEnabled) return

    if (hasGyroData) {
        setCameraQuaternionFromGyro(
            camera.quaternion,
            gyroAlpha,
            gyroBeta,
            gyroGamma,
            screenOrientation
        )
    }

    const step = movementSpeed * delta
    const forward = new THREE.Vector3()
    const right = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)

    camera.getWorldDirection(forward)
    right.crossVectors(forward, up).normalize()

    if (movementState.forward) camera.position.addScaledVector(forward, step)
    if (movementState.back) camera.position.addScaledVector(forward, -step)
    if (movementState.left) camera.position.addScaledVector(right, -step)
    if (movementState.right) camera.position.addScaledVector(right, step)
    if (movementState.up) camera.position.addScaledVector(up, step)
    if (movementState.down) camera.position.addScaledVector(up, -step)

    controls.target.copy(camera.position).add(forward)
}

window.addEventListener('resize', onWindowResize, false)
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
    labelRenderer.setSize(window.innerWidth, window.innerHeight)
}

const stars: { [id: number]: Star } = {}
const constellations: { [name: string]: Constellation } = {}

//bsc5.dat @ http://tdc-www.harvard.edu/catalogs/bsc5.readme
const bsc5dat = new XMLHttpRequest()
bsc5dat.open('GET', '/data/bsc5.dat')
bsc5dat.onreadystatechange = function () {
    if (bsc5dat.readyState === 4) {
        const starData = bsc5dat.responseText.split('\n')
        const positions = new Array()
        const colors = new Array()
        const color = new THREE.Color()
        const sizes = new Array()

        starData.forEach((row) => {
            let star: Star = {
                id: Number(row.slice(0, 4)),
                name: row.slice(4, 14).trim(),
                gLon: Number(row.slice(90, 96)),
                gLat: Number(row.slice(96, 102)),
                mag: Number(row.slice(102, 107)),
                spectralClass: row.slice(129, 130),
                v: new THREE.Vector3(),
            }

            stars[star.id] = star

            star.v = new THREE.Vector3().setFromSphericalCoords(
                100,
                ((90 - star.gLat) / 180) * Math.PI,
                (star.gLon / 180) * Math.PI
            )

            positions.push(star.v.x)
            positions.push(star.v.y)
            positions.push(star.v.z)

            switch (star.spectralClass) {
                case 'O':
                    color.setHex(0x91b5ff)
                    break
                case 'B':
                    color.setHex(0xa7c3ff)
                    break
                case 'A':
                    color.setHex(0xd0ddff)
                    break
                case 'F':
                    color.setHex(0xf1f1fd)
                    break
                case 'G':
                    color.setHex(0xfdefe7)
                    break
                case 'K':
                    color.setHex(0xffddbb)
                    break
                case 'M':
                    color.setHex(0xffb466)
                    break
                case 'L':
                    color.setHex(0xff820e)
                    break
                case 'T':
                    color.setHex(0xff3a00)
                    break
                default:
                    color.setHex(0xffffff)
            }

            const s = (star.mag * 26) / 255 + 0.18
            sizes.push(s)
            colors.push(color.r, color.g, color.b, s)
        })

        const starsGeometry = new THREE.BufferGeometry()
        starsGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        starsGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
        starsGeometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1))

        const starsMaterial = new THREE.ShaderMaterial({
            vertexShader: vertexShader(),
            fragmentShader: fragmentShader(),
            transparent: true,
        })

        const points = new THREE.Points(starsGeometry, starsMaterial)
        scene.add(points)

        // load constellationlines
        const constellationLinesDat = new XMLHttpRequest()
        constellationLinesDat.open('GET', '/data/ConstellationLines.dat')
        constellationLinesDat.onreadystatechange = function () {
            if (constellationLinesDat.readyState === 4) {
                const constellationLinesData = constellationLinesDat.responseText.split('\n')
                constellationLinesData.forEach((row) => {
                    if (!row.startsWith('#') && row.length > 1) {
                        const rowData = row.split(/[ ,]+/)
                        var points: THREE.Vector3[] = []
                        for (let i = 0; i < rowData.length - 2; i++) {
                            let starId = parseInt(rowData[i + 2].trim())
                            if (starId in stars) {
                                const star: Star = stars[starId]
                                points.push(star.v)

                                var starDiv = document.createElement('div')
                                starDiv.className = 'starLabel'
                                starDiv.textContent = star.name.substr(0, star.name.length - 3)
                                var starLabel = new CSS2DObject(starDiv)
                                starLabel.position.set(star.v.x, star.v.y, star.v.z)
                                starLabel.userData.type = 'starName'
                                scene.add(starLabel)
                            }
                        }
                        const constellationGeometry = new THREE.BufferGeometry().setFromPoints(
                            points
                        )
                        const constellationMaterial = new THREE.LineBasicMaterial({
                            color: 0x008888,
                        })
                        const constellationLine = new THREE.Line(
                            constellationGeometry,
                            constellationMaterial
                        )
                        constellationLine.userData.type = 'constellationLine'
                        scene.add(constellationLine)

                        //constellation label
                        let constellationLineBox: THREE.Box3 = new THREE.Box3().setFromObject(
                            constellationLine
                        )
                        const center = new THREE.Vector3()
                        constellationLineBox.getCenter(center)
                        
                        // Store constellation data
                        const constellationName = rowData[0]
                        constellations[constellationName] = {
                            name: constellationName,
                            center: center.clone()
                        }
                        
                        var constellationDiv = document.createElement('div')
                        constellationDiv.className = 'constellationLabel'
                        constellationDiv.textContent = constellationName
                        var constellationLabel = new CSS2DObject(constellationDiv)
                        constellationLabel.position.set(center.x, center.y, center.z)
                        constellationLabel.userData.type = 'constellationName'
                        scene.add(constellationLabel)
                    }
                })
                scene.rotation.x = 0.5
                scene.rotation.z = 1.0
            }
        }
        constellationLinesDat.send()
    }
}
bsc5dat.send()

function vertexShader() {
    return `
        attribute float size;
        attribute vec4 color;
        varying vec4 vColor;
        void main() {
            vColor = color;
            vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
            gl_PointSize = size * ( 250.0 / -mvPosition.z );
            gl_Position = projectionMatrix * mvPosition;
        }
    `
}

function fragmentShader() {
    return `
        varying vec4 vColor;
            void main() {
                gl_FragColor = vec4( vColor );
            }
    `
}

// Camera animation variables
let isCameraAnimating = false
let cameraAnimationDuration = 2000 // milliseconds
let cameraAnimationStart = 0
let cameraStartPosition = new THREE.Vector3()
let cameraTargetPosition = new THREE.Vector3()
let controlsStartTarget = new THREE.Vector3()
let controlsTargetPosition = new THREE.Vector3()

function animateCamera(targetPosition: THREE.Vector3) {
    if (isCameraAnimating) return
    
    isCameraAnimating = true
    cameraAnimationStart = Date.now()
    cameraStartPosition.copy(camera.position)
    cameraTargetPosition.copy(targetPosition).normalize().multiplyScalar(20)
    controlsStartTarget.copy(controls.target)
    controlsTargetPosition.copy(targetPosition)
    
    controls.enableDamping = false
}

function updateCameraAnimation() {
    if (!isCameraAnimating) return
    
    const elapsed = Date.now() - cameraAnimationStart
    const progress = Math.min(elapsed / cameraAnimationDuration, 1)
    
    // Easing function (easeInOutCubic)
    const easeProgress = progress < 0.5 
        ? 4 * progress * progress * progress 
        : 1 - Math.pow(-2 * progress + 2, 3) / 2
    
    camera.position.lerpVectors(cameraStartPosition, cameraTargetPosition, easeProgress)
    controls.target.lerpVectors(controlsStartTarget, controlsTargetPosition, easeProgress)
    controls.update()
    
    if (progress >= 1) {
        isCameraAnimating = false
        controls.enableDamping = true
    }
}

const stats = new Stats()
document.body.appendChild(stats.dom)

const guiData = {
    starNames: true,
    constellationLines: true,
    constellationNames: true,
}

const gui = new GUI()
gui.add(guiData, 'starNames').onChange(() => {
    scene.children.forEach((c: THREE.Object3D) => {
        if (c.userData.type === 'starName') {
            c.visible = guiData.starNames
        }
    })
})
gui.add(guiData, 'constellationLines').onChange(() => {
    scene.children.forEach((c: THREE.Object3D) => {
        if (c.userData.type === 'constellationLine') {
            c.visible = guiData.constellationLines
        }
    })
})
gui.add(guiData, 'constellationNames').onChange(() => {
    scene.children.forEach((c: THREE.Object3D) => {
        if (c.userData.type === 'constellationName') {
            c.visible = guiData.constellationNames
        }
    })
})

// Add constellation navigation folder
const constellationFolder = gui.addFolder('Constellations')

// Offset configuration for constellation centering
const constellationOffsets: { [key: string]: THREE.Vector3 } = {
    'Orion': new THREE.Vector3(-2, -2, 0),
    'Cancer': new THREE.Vector3(-30, -20, 0),
    'Leo': new THREE.Vector3(-2, -2, 0),
    'Virgo': new THREE.Vector3(-2, -2, 0),
    'Ursa Major': new THREE.Vector3(-2, -2, 0),
    'Ursa Minor': new THREE.Vector3(-2, -2, 0),
    'Cassiopeia': new THREE.Vector3(-2, -2, 0),
    'Pegasus': new THREE.Vector3(-2, -2, 0),
    'Andromeda': new THREE.Vector3(-2, -2, 0),
    'Perseus': new THREE.Vector3(-2, -2, 0),
    'Cepheus': new THREE.Vector3(-2, -2, 0),
    'Draco': new THREE.Vector3(-2, -2, 0),
}

const constellationButtons = {
    'Orion': () => constellations['Ori'] && animateCamera(constellations['Ori'].center.clone().add(constellationOffsets['Orion'])),
    'Cancer': () => constellations['Cnc'] && animateCamera(constellations['Cnc'].center.clone().add(constellationOffsets['Cancer'])),
    'Leo': () => constellations['Leo'] && animateCamera(constellations['Leo'].center.clone().add(constellationOffsets['Leo'])),
    'Virgo': () => constellations['Vir'] && animateCamera(constellations['Vir'].center.clone().add(constellationOffsets['Virgo'])),
    'Ursa Major': () => constellations['UMa'] && animateCamera(constellations['UMa'].center.clone().add(constellationOffsets['Ursa Major'])),
    'Ursa Minor': () => constellations['UMi'] && animateCamera(constellations['UMi'].center.clone().add(constellationOffsets['Ursa Minor'])),
    'Cassiopeia': () => constellations['Cas'] && animateCamera(constellations['Cas'].center.clone().add(constellationOffsets['Cassiopeia'])),
    'Pegasus': () => constellations['Peg'] && animateCamera(constellations['Peg'].center.clone().add(constellationOffsets['Pegasus'])),
    'Andromeda': () => constellations['And'] && animateCamera(constellations['And'].center.clone().add(constellationOffsets['Andromeda'])),
    'Perseus': () => constellations['Per'] && animateCamera(constellations['Per'].center.clone().add(constellationOffsets['Perseus'])),
    'Cepheus': () => constellations['Cep'] && animateCamera(constellations['Cep'].center.clone().add(constellationOffsets['Cepheus'])),
    'Draco': () => constellations['Dra'] && animateCamera(constellations['Dra'].center.clone().add(constellationOffsets['Draco'])),
}

Object.entries(constellationButtons).forEach(([name, callback]) => {
    constellationFolder.add({ [name]: callback }, name)
})

constellationFolder.open()

function animate() {
    const delta = clock.getDelta()
    updateCameraAnimation()
    updateGyroAndMovement(delta)
    controls.update()

    renderer.render(scene, camera)
    labelRenderer.render(scene, camera)

    stats.update()
}
