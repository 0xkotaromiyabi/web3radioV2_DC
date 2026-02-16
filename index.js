require('dotenv').config();
const { Client, GatewayIntentBits, SlashCommandBuilder, REST, Routes, EmbedBuilder } = require('discord.js');
const { joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus, StreamType, NoSubscriberBehavior, getVoiceConnection } = require('@discordjs/voice');
const stations = require('./stations');
const { applicationId } = require('./config');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates
    ]
});

const player = createAudioPlayer({
    behaviors: {
        noSubscriber: NoSubscriberBehavior.Pause,
    },
});

client.on('ready', async () => {
    console.log(`Logged in as ${client.user.tag}!`);

    // Register slash commands
    const commands = [
        new SlashCommandBuilder()
            .setName('radio')
            .setDescription('Radio commands')
            .addSubcommand(sub =>
                sub.setName('list')
                    .setDescription('List available stations')
            )
            .addSubcommand(sub =>
                sub.setName('play')
                    .setDescription('Play a radio station')
                    .addStringOption(opt =>
                        opt.setName('id')
                            .setDescription('The ID of the station to play')
                            .setRequired(true)
                            .addChoices(...stations.map(s => ({ name: s.name, value: s.id })))
                    )
            )
            .addSubcommand(sub =>
                sub.setName('stop')
                    .setDescription('Stop the radio and leave the voice channel')
            )
    ].map(command => command.toJSON());

    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

    try {
        console.log('Started refreshing application (/) commands.');
        await rest.put(Routes.applicationCommands(applicationId), { body: commands });
        console.log('Successfully reloaded application (/) commands.');
    } catch (error) {
        console.error(error);
    }
});

client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'radio') {
        const subcommand = interaction.options.getSubcommand();

        if (subcommand === 'list') {
            const embed = new EmbedBuilder()
                .setTitle('Available Radio Stations')
                .setColor('#0099ff')
                .addFields(stations.map(s => ({
                    name: `${s.name} (id: ${s.id})`,
                    value: `${s.genre} - ${s.description}`
                })));

            await interaction.reply({ embeds: [embed] });
        }

        if (subcommand === 'play') {
            const stationId = interaction.options.getString('id');
            const station = stations.find(s => s.id === stationId);

            if (!station) {
                return interaction.reply('Station not found.');
            }

            const voiceChannel = interaction.member.voice.channel;
            if (!voiceChannel) {
                return interaction.reply('You need to be in a voice channel to play radio!');
            }

            try {
                const connection = joinVoiceChannel({
                    channelId: voiceChannel.id,
                    guildId: interaction.guild.id,
                    adapterCreator: interaction.guild.voiceAdapterCreator,
                });

                const resource = createAudioResource(station.streamUrl, {
                    inputType: StreamType.Arbitrary,
                });

                player.play(resource);
                connection.subscribe(player);

                const embed = new EmbedBuilder()
                    .setTitle(`Now playing: ${station.name}`)
                    .setDescription(station.description)
                    .setThumbnail(station.image_url)
                    .setColor('#00ff00')
                    .setTimestamp();

                await interaction.reply({ embeds: [embed] });
            } catch (error) {
                console.error(error);
                await interaction.reply('Failed to join voice channel or play radio.');
            }
        }

        if (subcommand === 'stop') {
            const connection = getVoiceConnection(interaction.guild.id);

            if (connection) {
                player.stop();
                connection.destroy();
                await interaction.reply('Stopped the radio and left the voice channel.');
            } else {
                await interaction.reply('I am not in a voice channel!');
            }
        }
    }
});

player.on(AudioPlayerStatus.Idle, () => {
    console.log('Player is idle');
});

player.on('error', error => {
    console.error(`Error: ${error.message} with resource`);
});

client.login(process.env.DISCORD_TOKEN);
