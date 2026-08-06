import { NextResponse } from "next/server";
import { exec } from "child_process";


function runCommand(command: string): Promise<string> {

  return new Promise((resolve, reject) => {

    exec(command, (error, stdout, stderr) => {

      if (error) {
        reject(stderr || error.message);
        return;
      }

      resolve(stdout);

    });

  });

}


// Ollama universale
function getOllamaCommand() {

  return "ollama";

}




export async function GET() {

  try {


    const ollama = getOllamaCommand();


    const result = await runCommand(
      `${ollama} list`
    );



    const models = result
      .split("\n")
      .slice(1)
      .filter(Boolean)
      .map((line) => ({

        model: line
          .trim()
          .split(/\s+/)[0]

      }));



    return NextResponse.json({

      models

    });



  } catch (err) {


    console.error(err);


    return NextResponse.json({

      models: []

    });


  }

}






export async function POST(req: Request) {


  try {


    const body = await req.json();


    const {
      action,
      model
    } = body;



    console.log("ACTION:", action);
    console.log("MODEL:", model);




    if (!model) {


      return NextResponse.json(

        {
          error:"Modello mancante"
        },

        {
          status:400
        }

      );

    }




    const ollama = getOllamaCommand();





    // DOWNLOAD MODELLO

    if(action === "pull") {


      console.log(
        "Download:",
        model
      );



      exec(

        `cmd.exe /c start "Ollama Download" cmd.exe /k "${ollama} pull ${model}"`

      );



      return NextResponse.json({

        success:true,

        message:"Download avviato"

      });


    }







    // AVVIO MODELLO

    if(action === "run") {



      console.log(
        "Avvio:",
        model
      );



      exec(

        `cmd.exe /c start "Ollama Chat" cmd.exe /k "${ollama} run ${model}"`

      );



      return NextResponse.json({

        success:true,

        message:"Modello avviato"

      });


    }






    return NextResponse.json(

      {
        error:"Azione non valida"
      },

      {
        status:400
      }

    );





  } catch(err) {


    console.error(err);



    return NextResponse.json(

      {
        error:String(err)
      },

      {
        status:500
      }

    );


  }

}