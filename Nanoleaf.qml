Item {
	anchors.fill: parent
	Column{
        width: parent.width
        height: parent.height
		spacing: 10

		Rectangle{
			id: scanningItem
			height: 50
			width: childrenRect.width + 15
			visible: service.controllers.length === 0
			color: theme.background3
			radius: theme.radius

			BusyIndicator {
				id: scanningIndicator
				height: 30
				anchors.verticalCenter: parent.verticalCenter
				width: parent.height
				Material.accent: "#88FFFFFF"
				running: scanningItem.visible
			}

			Column{
				width: childrenRect.width
				anchors.left: scanningIndicator.right
				anchors.verticalCenter: parent.verticalCenter

				Text{
					color: theme.secondarytextcolor
					text: "Searching network for Nanoleaf Controllers"
					font.pixelSize: 14
					font.family: "Montserrat"
				}
				Text{
					color: theme.secondarytextcolor
					text: "This may take several minutes..."
					font.pixelSize: 14
					font.family: "Montserrat"
				}
			}
		}

        ListView {
			id: controllerList
			model: service.controllers
			width: contentItem.childrenRect.width + 5
			height: parent.height - 10

		    ScrollBar.vertical: ScrollBar {
				id: controllerListScrollBar
				anchors.left: parent.right
				width: 10
				visible: parent.height < parent.contentHeight
				policy: ScrollBar.AlwaysOn

				height: parent.availableHeight
				contentItem: Rectangle {
					radius: parent.width / 2
					color: theme.scrollBar
				}
			}

			delegate: Item {
				width: content.childrenRect.width + content.padding
            	height: content.childrenRect.height + content.padding
				property var controller: model.modelData.obj

				Rectangle {
					width: parent.width
					height: parent.height
					color: "#3baf29"
					radius: theme.radius
				}
				SIconButton{
                    id: iconButton
                    height: 40
                    width: 40
                    source: "qrc:/images/Resources/Icons/Material/settings_white_48dp.svg"
                    opacity: .4
                    anchors{
                        right: parent.right
                    }

                    onClicked: {
                        menu.open()
                    }
                }

                SContextMenu{
                    id: menu
                    x: parent.width - 10
                    visible: menu.opened
                    MenuItem{
                        text: "Forget Controller"
                        onTriggered: {
                            console.log(`Removing Controller ${controller.id} from IP cache.`)
                            discovery.forgetController(controller.id)
                        }
                    }
                }
				Column {
					id: content
					width: childrenRect.width + content.padding * 2
					spacing: 10
					padding: 10

					Image {
						height: 50
						source: "https://marketplace.signalrgb.com/brands/products/nanoleaf/dark_logo.png"
						fillMode: Image.PreserveAspectFit
						antialiasing: true
						mipmap:true
					}

					Text{
						color: theme.primarytextcolor
						text: controller.name
						font.pixelSize: 16
						font.family: "Poppins"
						font.bold: true
					}

					Text{
						color: theme.primarytextcolor
						text: `Id: ${controller.id} |  Model: ${controller.model}`
					}

					Text{
						color: theme.primarytextcolor
						text: `Ip: ${controller.ip != "" ? controller.ip : "Unknown" } |  Firmware: ${controller.firmwareVersion}`
					}
					Text{
						visible: controller.connected
						color: theme.primarytextcolor
						text: `Status: Linked`
					}

					Item{
						height: 30
						width: parent.width
						visible: controller.currentlyValidatingIP

						Row{
							spacing: 5
							BusyIndicator {
								height: 30
								width: parent.height
								Material.accent: "#88FFFFFF"
							}
							Text{
								color: theme.primarytextcolor
								text: `Currently Validating IP Address...`
								anchors.verticalCenter: parent.verticalCenter
							}
						}
					}
					Item{
						height: 30
						width: parent.width
						visible: controller.currentlyResolvingIP

						Row{
							spacing: 5
							BusyIndicator {
								height: 30
								width: parent.height
								Material.accent: "#88FFFFFF"
							}
							Text{
								color: theme.primarytextcolor
								text: `Currently Resolving IP Address...`
								anchors.verticalCenter: parent.verticalCenter
							}
						}
					}

					Text{
						visible: controller.failedToValidateIP
						color: theme.warn
						width: parent.width - content.padding * 2
						text: `Failed to validate ip address. Are you sure it's there?`
						wrapMode: Text.WrapAtWordBoundaryOrAnywhere
					}

					Item{
						visible: !controller.connected || controller.waitingforlink
						width: parent.width - content.padding * 2
						height: 50

						Rectangle {
							width: parent.width
							height: parent.height
							color: "#22ffffff"
							radius: 5
						}
						Text{
							height: parent.height
							x: 10
							color: theme.primarytextcolor
							verticalAlignment: Text.AlignVCenter
							text: (controller.connected === true) ? "Linked" : (controller.waitingforlink === true) ? "Waiting For Link..."+controller.retriesleft : "Not Linked"
						}
						ToolButton {
							height: 50
							width: 120
							anchors.verticalCenter: parent.verticalCenter
							font.family: "Poppins"
							font.bold: true
							visible: !controller.connected && !controller.waitingforlink
							text: "Link"
							anchors.right: parent.right
							onClicked: {
								controller.startLink();
							}
						}
						BusyIndicator {
							y: 10
							height: 30
							width: parent.height
							Material.accent: "#88FFFFFF"
							anchors.right: parent.right
							visible: controller.waitingforlink === true
						}
					}
					Text{
						width: parent.width
						color: theme.primarytextcolor
						verticalAlignment: Text.AlignVCenter
						visible: !controller.connected
						text: "To link this controller start the linking process above, then open the Nanoleaf app > device > API auth window (or hold the controller's power button until it flashes)."
						wrapMode: Text.WrapAtWordBoundaryOrAnywhere
					}
				}
			}
        }
    }
}
