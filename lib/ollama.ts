const OLLAMA_URL = "http://localhost:11434";


export async function getModels(){

    const response = await fetch(
        `${OLLAMA_URL}/api/tags`
    );


    if(!response.ok){

        throw new Error(
            "Ollama non disponibile"
        );

    }


    const data = await response.json();


    return data.models;

}



export async function runModel(
    model:string,
    prompt:string
){


    const response = await fetch(
        `${OLLAMA_URL}/api/generate`,
        {

            method:"POST",

            headers:{
                "Content-Type":"application/json"
            },

            body:JSON.stringify({

                model,

                prompt,

                stream:false

            })

        }
    );


    const data = await response.json();


    return data.response;


}