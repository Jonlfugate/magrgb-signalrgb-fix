export function Name() { return "Nanoleaf"; }
export function Version() { return "1.2.0-magrgb"; }
export function Type() { return "network"; }
export function Publisher() { return "WhirlwindFX + MAGRGB fix"; }
export function Size() { return [48, 48]; }
export function DefaultPosition() {return [75, 70]; }
export function DefaultScale(){return 1.0;}
/* global
discovery:readonly
controller:readonly
turnOffOnShutdown:readonly
magrgbZones:readonly
magrgbMaxFps:readonly
*/
export function ControllableParameters() {
	return [
		{"property":"turnOffOnShutdown", "group":"settings", "label":"Turn Panels off on Shutdown", "type":"boolean", "default":"false"},
		{"property":"magrgbZones", "group":"settings", "label":"MAGRGB / layout-less zone count", "step":"1", "type":"number", "min":"1", "max":"100", "default":"41"},
		{"property":"magrgbMaxFps", "group":"settings", "label":"Max FPS (layout-less streaming)", "step":"1", "type":"number", "min":"1", "max":"60", "default":"30"},
	];
}
const BIG_ENDIAN = true;
/** @type {NanoleafDevice} */
let Nanoleaf;
let lastUpdateTime = Date.now();

// Models that DON'T expose a panelLayout over the OpenAPI (GET / omits it,
// /panelLayout/layout returns HTTP 500). For these we synthesize a linear
// strip layout instead of crashing. Secretlab MAGRGB = Nanoleaf NL72S2.
const LAYOUTLESS_MODELS = ["NL72S2"];

export function Initialize() {
	device.setName(controller.name);

	switch (controller.name.split(" ")[0]) {
		case "Lines":
			device.setImageFromUrl("https://assets.signalrgb.com/devices/brands/nanoleaf/misc/lines.png")
			break;
		case "Canvas":
			device.setImageFromUrl("https://assets.signalrgb.com/devices/brands/nanoleaf/misc/canvas.png")
			break;
		case "Shapes":
			device.setImageFromUrl("https://assets.signalrgb.com/devices/brands/nanoleaf/misc/shapes.png")
			break;
		default:
			device.setImageFromUrl("https://assets.signalrgb.com/devices/brands/nanoleaf/misc/shapes.png")
			break;
	}

	device.addFeature("udp");

	device.log("Obj host "+controller.hostname+":"+controller.port+"@"+controller.key);

	if(!Nanoleaf){

		Nanoleaf = new NanoleafDevice(controller);

		Nanoleaf.ExtractPanelInformation(controller.panelinfo);
		Nanoleaf.InitializeDevice();
	}

	Nanoleaf.openAttempts = 0;
}


export function Render() {

	if(Nanoleaf.streamOpen){
		// Gen 1 Panels, and layout-less strips (NL72S2), require a frame rate limiter.
		if(Nanoleaf.frameIntervalMs <= 0){
			Nanoleaf.SendColorsv2();
		}else if(lastUpdateTime < Date.now() - Nanoleaf.frameIntervalMs){
			Nanoleaf.SendColorsv2();
			lastUpdateTime = Date.now();
		}

	}else if(Nanoleaf.openAttempts < Nanoleaf.MaxAttemptsToOpenStream){
		if(Date.now() - Nanoleaf.lastOpenAttemptTime > 5000){
			Nanoleaf.lastOpenAttemptTime = Date.now();
			Nanoleaf.openAttempts++;
			Nanoleaf.StartStream();
		}
	}else{
		// Alert User....
		device.log(`Failed To Open Stream after ${Nanoleaf.openAttempts} Attempts! Aborting Rendering...`);
	}
}

export function Shutdown(suspend) {
	Nanoleaf.streamOpen = false;

	Nanoleaf.Shutdown();

	if(turnOffOnShutdown){
		Nanoleaf.protocol.TurnOff();
	}
}

class NanoleafDevice{
	constructor(controller){
		this.ip = controller.ip;
		this.key = controller.key;
		this.port = controller.port;
		this.model = controller.model;
		this.streamingPort = 0;
		this.streamOpen = false;
		this.protocol = new NanoleafProtocol(controller);
		this.openAttempts = 0;
		this.MaxAttemptsToOpenStream = 5;
		this.lastOpenAttemptTime = 0;
		this.config = {
			originalBrightness: 100,
			originalEffect: ""
		};
		this.ScaleFactor = 12;
		/** @type {LedPosition} */
		this.size = [0, 0];
		this.lightCount = 0;
		/** @type {NanoLeafPanelInfo[]} */
		this.panels = [];
		this.effectList = [];
		this.firmwareVerion = "0.0.0";
		this.isGen1 = false;
		this.isSynthetic = false;
		this.frameIntervalMs = 0; // 0 = unthrottled
		this.ledNames = [];
		this.ledPositions = [];
	}

	NormalizeDeviceSize(){
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;

		for(const panel of this.panels){
			minX = Math.min(minX, panel.x);
			minY = Math.min(minY, panel.y);
			maxX = Math.max(maxX, panel.x);
			maxY = Math.max(maxY, panel.y);
		}

		this.size = [Math.ceil((maxX) / this.ScaleFactor) + 1, Math.ceil((maxY) / this.ScaleFactor) + 1];
		device.log(`Scale Factor: ${this.ScaleFactor}, Ending Size ${this.size}`);
		device.setSize(this.size);
	}

	SynthesizeLayout(count){
		device.log(`No panelLayout from device (model ${this.model}). Synthesizing ${count}-zone linear strip.`);
		const positionData = [];
		for(let i = 0; i < count; i++){
			positionData.push({ panelId: i, x: i, y: 0, o: 0, shapeType: 0 });
		}

		// x is spaced by 1 unit per zone, so use a ScaleFactor of 1 to get one
		// canvas column per zone (otherwise 41 zones collapse into a few pixels).
		this.ScaleFactor = 1;
		this.isSynthetic = true;

		return { numPanels: count, sideLength: 0, positionData };
	}

	ExtractPanelInformation(panelConfig){
		this.firmwareVerion = panelConfig.firmwareVersion ?? "0.0.0";
		device.log(`Controller Firmware Version: ${this.firmwareVerion}`);

		let layout = panelConfig?.panelLayout?.layout;
		const layoutless = LAYOUTLESS_MODELS.includes(this.model) ||
			!layout || !layout.numPanels || !Array.isArray(layout.positionData);

		if(layoutless){
			const count = (typeof magrgbZones === "number" && magrgbZones > 0) ? magrgbZones : 41;
			layout = this.SynthesizeLayout(count);
			// Layout-less strips (Essentials/NL72S2, fw 4.x) need a frame limiter.
			const fps = (typeof magrgbMaxFps === "number" && magrgbMaxFps > 0) ? magrgbMaxFps : 30;
			this.frameIntervalMs = Math.floor(1000 / fps);
			device.log(`Layout-less device: limiting to ${fps} FPS (${this.frameIntervalMs}ms).`);
		}else{
			// FPS on Gen 1 panels (firmware < 6.5.1) should be limited to ~10-20fps.
			if(Semver.isLessThan(this.firmwareVerion, "6.5.1")){
				device.log(`Panels with firmware lower than 6.5.1 have limited frame rate.`);
				this.isGen1 = true;
				this.frameIntervalMs = 50;
			}
		}

		this.lightCount = layout.numPanels;
		device.log("Number of lights: " + this.lightCount);
		this.panels = layout.positionData;

		this.NormalizeDeviceSize();

		this.ledNames = [];
		this.ledPositions = [];

		for(const panel of this.panels){
			// On real multi-panel Nanoleaf gear, panelId 0 is the controller and
			// is not a light. On synthetic strips every zone (incl. 0) is a light.
			if(!this.isSynthetic && panel.panelId === 0){
				continue;
			}

			this.ledNames.push(`Zone: ${panel.panelId.toString()}`);
			this.ledPositions.push([Math.floor(panel.x / this.ScaleFactor), Math.floor(panel.y / this.ScaleFactor)]);
		}

		device.setControllableLeds(this.ledNames, this.ledPositions);

		const effectsList = [];
		const rawEffects = panelConfig?.effects?.effectsList;

		if(Array.isArray(rawEffects)){
			for(let i = 0; i < rawEffects.length; i ++){
				const effect = rawEffects[i];

				if(effect !== "*Dynamic*" && effect !== "*ExtControl*"){
					effectsList.push(effect);
				}
			}
		}

		this.effectList = effectsList;
	}

	InitializeDevice(){
		device.log(`Fetching Current Hardware Config...`);

		const currentBrightness = this.protocol.GetBrightness();

		if(currentBrightness.value !== undefined){
			this.config.originalBrightness = currentBrightness.value;
		}else{
			device.log("Failed to read device brightness. Defaulting to 100...");
			this.config.originalBrightness = 100;
		}

		device.log(`Current Brightness: ${this.config.originalBrightness}`);

		const currentEffect = this.protocol.GetCurrentEffect();

		if(typeof currentEffect !== "string"){
			this.config.originalEffect = "Unknown";
		}else if(currentEffect !== "*Dynamic*" && currentEffect !== "*ExtControl*"){
			this.config.originalEffect = currentEffect;
		}

		device.log(`Current Effect: ${this.config.originalEffect}`);

		this.protocol.SetBrightness(100);

		this.StartStream();
	}

	StartStream(){
		device.log(`Starting Stream with key: [${this.key}]`);

		const result = this.protocol.StartStreamV2();

		if(result){
			this.streamOpen = true;
			this.streamingPort = result.streamingPort;
		}
	}

	Shutdown(){
		device.log(`Setting device back to previous settings...`);
		this.protocol.SetBrightness(this.config.originalBrightness);

		if(this.config.originalEffect === "" && this.effectList.length > 0){
			device.log(`Shutdown(): invalid original effect. Setting to first effect found: [${this.effectList[0]}]`);
			this.protocol.SetCurrentEffect(this.effectList[0]);

			return;
		}

		if(this.config.originalEffect && this.config.originalEffect !== "Unknown"){
			this.protocol.SetCurrentEffect(this.config.originalEffect);
		}
	}

	SendColorsv2(){
		const packet = [];
		packet[0] = 0;
		packet[1] = this.lightCount;

		for(const [iIdx, lightinfo] of this.panels.entries()) {

			const startidx = 2 + (iIdx * 8);
			packet[startidx] = (lightinfo.panelId >> 8) & 0xFF;
			packet[startidx + 1] = lightinfo.panelId & 0xFF;

			const x = this.size[0] - (lightinfo.x / this.ScaleFactor) - 1;
			const y = (lightinfo.y / this.ScaleFactor);

			const col = device.color(x, y);
			packet[startidx + 2] = col[0]; //r
			packet[startidx + 3] = col[1]; //g
			packet[startidx + 4] = col[2]; //b
			packet[startidx + 5] = 0; //w
			packet[startidx + 6] = 0; //transition time hi
			packet[startidx + 7] = 1; //transition time lo (1 = 100ms)

		}

		if (this.streamOpen) {
			udp.send(this.ip, this.streamingPort, packet, BIG_ENDIAN);
		}
	}
}
class NanoleafProtocol{
	constructor(controller){
		this.ip = controller.ip;
		this.port = controller.port;
		this.key = controller.key;
	}

	StartStreamV2(){
		const instance = this;
		let output = {};
		XmlHttp.Put(`http://${this.ip}:${this.port}/api/v1/${this.key}/effects`, (xhr) => {
			if (xhr.readyState === 4 && xhr.status === 204) {
				output = {
					streamingAddress: instance.ip,
					streamingPort: 60222,
				};
			}
		},
		{
			"write":{
				"command":"display",
				"animType":"extControl",
				"extControlVersion":"v2"
			}
		});

		return output;
	}

	GetCurrentEffect(){
		let output = {error: true};
		XmlHttp.Get(`http://${this.ip}:${this.port}/api/v1/${this.key}/effects/select`, (xhr) => {
			if (xhr.readyState === 4) {
				if(xhr.responseText) {
					output = JSON.parse(xhr.responseText);
				}else{
					device.log(`GetCurrentEffect(): Command Failed with status: ${xhr.status}`);
				}
			}
		});

		return output;
	}
	SetCurrentEffect(effectName){
		let output = false;
		device.log(`Setting current effect: ${effectName}`);

		XmlHttp.Put(`http://${this.ip}:${this.port}/api/v1/${this.key}/effects`, (xhr) => {
			if (xhr.readyState === 4) {
				if(xhr.status === 204) {
					output = true;
				}else{
					device.log(`SetCurrentEffect(): Command Failed with status: ${xhr.status}`);
				}
			}
		},
		{
		  "select" : effectName
		});

		return output;
	}

	GetBrightness(){
		let output = {error: true};
		XmlHttp.Get(`http://${this.ip}:${this.port}/api/v1/${this.key}/state/brightness`, (xhr) => {
			if (xhr.readyState === 4) {

				if(xhr.responseText) {
					output = JSON.parse(xhr.responseText);
				}else{
					device.log(`GetBrightness(): Command Failed with status: ${xhr.status}`);
				}
			}
		});

		return output;
	}
	SetBrightness(brightness){
		let output = false;
		XmlHttp.Put(`http://${this.ip}:${this.port}/api/v1/${this.key}/state/brightness`, (xhr) => {

			if (xhr.readyState === 4){
				if(xhr.status === 204) {
					output = true;
				}else{
					device.log(`SetBrightness(): Command Failed with status: ${xhr.status}`);
				}
			}
		},
		{
		  "brightness" : {"value":brightness}
		});

		return output;
	}
	TurnOff(){
		let output = false;
		XmlHttp.Put(`http://${this.ip}:${this.port}/api/v1/${this.key}/state`, (xhr) => {
			if (xhr.readyState === 4) {
				if(xhr.status === 204) {
					output = true;
				}else{
					device.log(`TurnOff(): Command Failed with status: ${xhr.status}`);
				}
			}
		},
		{"on" : {"value": false}}
		);

		return output;
	}
}

// -------------------------------------------<( Discovery Service )>--------------------------------------------------


export function DiscoveryService() {
	this.IconUrl = "https://assets.signalrgb.com/brands/nanoleaf/logo.png";

	this.MDns = [
		"_nanoleafapi._tcp.local."
	];
	this.firstRun = true;
	this.cache = new IPCache();

	this.Initialize = function(){
		service.log("Initializing Plugin!");
		service.log("Searching for network devices...");
	};

	this.Update = function() {
		for(const cont of service.controllers){
			cont.obj.update();
		}

		if(this.firstRun){
			this.firstRun = false;
			this.LoadCachedDevices();
		}

	};

	this.Discovered = function(value) {
		service.log(`New host discovered!`);
		service.log(value);
		this.CreateController(value);
	};

	this.Removal = function(value){
		service.log(`${value.hostname} was removed from the network!`);
	};

	this.LoadCachedDevices = function(){
		service.log("Loading Cached Devices...");

		for(const [key, value] of this.cache.Entries()){
			service.log(`Found Cached Device: [${key}: ${JSON.stringify(value)}]`);
			this.CreateController(value);
		}

	};

	this.CreateController = function(value){
		const controller = service.getController(value.id);

		if (controller === undefined) {
			service.addController(new NanoleafBridge(value));
		} else {
			controller.updateWithValue(value);
			service.log(`Updated: ${controller.name}`);
		}
	};
	this.forgetController = function(id){
		this.cache.Remove(id);
		for(const controller of service.controllers){
			if(controller.id === id){
				service.suppressController(controller);
				service.removeController(controller);

				return;
			}
		}
	}
}


class NanoleafBridge {
	constructor(value){

		this.updateWithValue(value);
		this.key = service.getSetting(this.id, "key") ?? "";
		this.connected = this.key != "";
		this.waitingforlink = false;
		this.retriesleft = 60;
		this.ip = "";
		this.deviceCreated = false;
		this.panelinfo = undefined;
		this.lastPollTime = 0;
		this.currentlyValidatingIP = false;
		this.failedToValidateIP = false;
		this.currentlyResolvingIP = false;

		service.log(`Constructed: ${this.name}`);

		if(value?.ip){
			this.ValidateIPAddress(value?.ip);
		}else{
			this.ResolveIpAddress();
		}
	}

	ValidateIPAddress(ip){
		this.currentlyValidatingIP = true;
		service.updateController(this);

		const instance = this;
		service.log(`Attempting to validate ip address: ${ip}`);

		XmlHttp.Post(`http://${ip}:${this.port}/api/v1/new`, (xhr) => {
			service.log(`ValidateIPAddress: State: ${xhr.readyState}, Status: ${xhr.status}`);

			if(xhr.readyState === 4){
				if(xhr.status === 403){
					service.log(`ip [${ip}] made a valid call!`);
					instance.ip = ip;
				}

				if(xhr.status === 0){
					service.log(`Error: ip [${ip}] made an invalid call! It's likely not a valid ip address for a nanoleaf device...`);
					instance.failedToValidateIP = true;
					instance.ResolveIpAddress();
				}

				instance.currentlyValidatingIP = false;
				service.updateController(instance);
			}
		},
		{/* No Data*/},
		true);
	}

	cacheControllerInfo(){
		discovery.cache.Add(this.id, {
			hostname: this.hostname,
			name: this.name,
			port: this.port,
			firmwareVersion: this.firmwareVersion,
			model: this.model,
			id: this.id,
			ip: this.ip
		});
	}

	updateWithValue(value) {
		this.hostname = value?.hostname;
		this.name = value?.name ?? "Unknown Name";
		this.port = value.port;
		this.firmwareVersion = value.srcvers ?? value.firmwareVersion;
		this.model = value.md ?? value?.model ?? "Unknown Model";
		this.id = value.id;
		service.updateController(this);
	}

	ResolveIpAddress(){
		service.log("Attempting to resolve IPV4 address...");
		this.currentlyResolvingIP = true;
		service.updateController(this);

		const instance = this;
		service.resolve(this.hostname, (host) => {
			if(instance.ip != ""){
				return;
			}

			if(host.protocol === "IPV4"){
				instance.ip = host.ip;

				service.log(`Found IPV4 address: ${host.ip}`);

				instance.cacheControllerInfo();
				this.currentlyResolvingIP = false;
				this.failedToValidateIP = false;
				service.updateController(instance);
			}else if(host.protocol === "IPV6"){
				service.log(`Skipping IPV6 address: ${host.ip}`);
			}else{
				service.log(`unknown IP config: [${JSON.stringify(host)}]`);
			}
		});
	}

	update() {
		if (this.waitingforlink){
			this.retriesleft--;
			this.makeRequest();

			if (this.retriesleft <= 0) {
				this.waitingforlink = false;
			}

			service.updateController(this);

			return;
		}

		if(this.ip === ""){
			return;
		}

		if(this.connected && !this.panelinfo){
			this.getClusterInfo();
		}
	}

	setKey(response) {
		service.log("Setting key: "+response.auth_token);

		this.key = response.auth_token;
		service.saveSetting(this.id, "key", this.key);

		this.retriesleft = 0;
		this.waitingforlink = false;
		this.connected = true;
		service.updateController(this);
	}

	getClusterInfo() {
		const instance = this;
		service.log(`Requesting Panel Info...`);
		service.log(`http://${this.ip}:${this.port}/api/v1/${this.key}/`);
		XmlHttp.Get(`http://${this.ip}:${this.port}/api/v1/${this.key}/`, (xhr) => {

			if (xhr.readyState === 4 && xhr.status === 200) {
				service.log(`Panel Info Grabbed`);
				instance.setDetails(JSON.parse(xhr.response));
			}
		}, true);
	}

	makeRequest(){
		const instance = this;
		XmlHttp.Post(`http://${this.ip}:${this.port}/api/v1/new`, (xhr) => {
			service.log(`Make Request: State: ${xhr.readyState}, Status: ${xhr.status}`);

			if (xhr.readyState === 4 && xhr.status === 200) {
				instance.setKey(JSON.parse(xhr.response));
			}
		},
		{/* No Data*/},
		 true);
	}
	/** @param {NanoLeafResponsePacket} response */
	setDetails(response) {

		this.panelinfo = response;
		this.firmwareVersion = response.firmwareVersion;
		this.hostname = response.name;
		this.model = response.model;

		service.log(this.panelinfo);
		this.cacheControllerInfo();

		service.updateController(this);

		if(!this.deviceCreated){
			this.deviceCreated = true;
			service.announceController(this);
		}
	}

	startLink() {
		this.retriesleft = 60;
		this.waitingforlink = true;

		service.updateController(this);
	}
}

// Swiper no XMLHttpRequest boilerplate!
class XmlHttp{
	static Get(url, callback, async = false){
		const xhr = new XMLHttpRequest();
		xhr.open("GET", url, async);

		xhr.setRequestHeader("Accept", "application/json");
		xhr.setRequestHeader("Content-Type", "application/json");

		xhr.onreadystatechange = callback.bind(null, xhr);

		xhr.send();
	}

	static Post(url, callback, data, async = false){
		const xhr = new XMLHttpRequest();

		xhr.open("POST", url, async);

		xhr.setRequestHeader("Accept", "application/json");
		xhr.setRequestHeader("Content-Type", "application/json");

		xhr.onreadystatechange = callback.bind(null, xhr);

		xhr.send(JSON.stringify(data));
	}
	static Delete(url, callback, data, async = false){
		const xhr = new XMLHttpRequest();
		xhr.open("DELETE", url, async);

		xhr.setRequestHeader("Accept", "application/json");
		xhr.setRequestHeader("Content-Type", "application/json");

		xhr.onreadystatechange = callback.bind(null, xhr);

		xhr.send(JSON.stringify(data));
	}
	static Put(url, callback, data, async = false){
		const xhr = new XMLHttpRequest();
		xhr.open("PUT", url, async);

		xhr.setRequestHeader("Accept", "application/json");
		xhr.setRequestHeader("Content-Type", "application/json");

		xhr.onreadystatechange = callback.bind(null, xhr);

		xhr.send(JSON.stringify(data));
	}
}
class IPCache{
	constructor(){
		this.cacheMap = new Map();
		this.persistanceId = "ipCache";
		this.persistanceKey = "cache";

		this.PopulateCacheFromStorage();
	}
	Add(key, value){
		service.log(`Adding ${key} to IP Cache...`);

		this.cacheMap.set(key, value);
		this.Persist();
	}

	Remove(key){
		this.cacheMap.delete(key);
		this.Persist();
	}
	Has(key){
		return this.cacheMap.has(key);
	}
	Get(key){
		return this.cacheMap.get(key);
	}
	Entries(){
		return this.cacheMap.entries();
	}

	PopulateCacheFromStorage(){
		service.log("Populating IP Cache from storage...");

		const storage = service.getSetting(this.persistanceId, this.persistanceKey);

		if(storage === undefined){
			service.log(`IP Cache is empty...`);

			return;
		}

		let mapValues;

		try{
			mapValues = JSON.parse(storage);
		}catch(e){
			service.log(e);
		}

		if(mapValues === undefined){
			service.log("Failed to load cache from storage! Cache is invalid!");

			return;
		}

		if(mapValues.length === 0){
			service.log(`IP Cache is empty...`);
		}

		this.cacheMap = new Map(mapValues);
	}

	Persist(){
		service.log("Saving IP Cache...");
		service.saveSetting(this.persistanceId, this.persistanceKey, JSON.stringify(Array.from(this.cacheMap.entries())));
	}

	DumpCache(){
		for(const [key, value] of this.cacheMap.entries()){
			service.log([key, value]);
		}
	}
}

class Semver{
	static isEqualTo(a, b){
		return this.compare(a, b) === 0;
	}
	static isGreaterThan(a, b){
		return this.compare(a, b) > 0;
	}
	static isLessThan(a, b){
		return this.compare(a, b) < 0;
	}
	static isGreaterThanOrEqual(a, b){
		return this.compare(a, b) >= 0;
	}
	static isLessThanOrEqual(a, b){
		return this.compare(a, b) <= 0;
	}

	static compare(a, b){
		const parsedA = a.split(".").map((x) => parseInt(x));
		const parsedB = b.split(".").map((x) => parseInt(x));

		return this.recursiveCompare(parsedA, parsedB);
	}

	static recursiveCompare(a, b){
		if (a.length === 0) { a = [0]; }

		if (b.length === 0) { b = [0]; }

		if (a[0] !== b[0] || (a.length === 1 && b.length === 1)) {
			if(a[0] < b[0]){
				return -1;
			}

			if(a[0] > b[0]){
				return 1;
			}

			return 0;

		}

		return this.recursiveCompare(a.slice(1), b.slice(1));
	}
}

export function ImageUrl(){
	return "https://assets.signalrgb.com/brands/nanoleaf/logo.png";
}
